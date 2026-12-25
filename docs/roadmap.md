# CURRENT AUTHORITATIVE CHECKPOINT — 2026-12-26 (PR #15 promoted to main)

**Main:** `main` at `ba0d66036c4d0d24677e58ed6fac1c2d3303302c` (post-promotion maintenance; automated test fixes committed directly to main).
**Preview branch:** `pwa/preview` at `4a8b9aeb4a7bd56a7026ffeb7d8f89b49b9a4676` (PR #269 documentation checkpoint merged).
**Deployed application code:** Preview deployment [run #51811799895](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51811799895) succeeded for application commit `3e2bd285bd46d16f44798bef232ef9807f64a859`. Documentation-only follow-up does not change application assets. URL: https://mehranbakhtarani-gif.github.io/Hesab/
**Integration candidate:** PR [#15](https://github.com/mehranbakhtarani-gif/Hesab/pull/15) merged at `edd52833ab4866d182ccad379cba4eb2720787d3`. All 9 exact-head checks on `511458caecd00407d0531cb0644c3ea175ff3baa` passed, including both Playwright shards, integration validation, PostgreSQL migration and dependency audit.

**Current main validation:** the latest test-only maintenance commit `ba0d66036c4d0d24677e58ed6fac1c2d3303302c` corrects Playwright fixtures to seed canonical IndexedDB and locates backup notices by their rendered text. Current exact-head checks: [Playwright #2779](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51861199355) and [Integration #2233](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51861199328) are running; [Dependency audit](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51861199312) passed. Deployed-PWA acceptance was skipped by its workflow condition. Do not mark the test fixes accepted until Playwright and integration complete.

## Phase completion (8 major phases)

**3 of 8 phases are closed (37.5% by phase count; not a weighted project estimate).** Physical-device testing remains consolidated in the final acceptance phases and is not represented as passed.

| Phase | Status | Remaining acceptance |
|---|---|---|
| 1. P2P and local persistence foundation | Complete | — |
| 2. Lifecycle v2 | Complete | — |
| 3. Local-first IndexedDB and automated recovery | **Complete** | Automated matrix passed: all 30 shared-key legacy migrations, missing mirrors, tombstones, stale/empty mirror authority, blocked/unreadable localStorage, quota failures, divergence, malformed data quarantine, interrupted restore replay/retry, and IndexedDB transaction rollback. Exact-head Integration CI and Playwright passed. Physical private-mode/eviction/restart checks remain in the final device gate. |
| 4. P2P + Supabase live sync | Core sync and authenticated synthetic bank round-trip passed twice | In-flight transient network outage; session expiry during active operation; physical three-device P2P and heterogeneous network/NAT acceptance. |
| 5. Encrypted cloud backup and restore | Upload/list/download/read-back and wrong-passphrase/tamper rejection passed; in-app restore browser acceptance merged in PR #263 | Cloud restore interrupted during an actual deployed-device operation and end-to-end restore on deployed devices. |
| 6. Remove legacy self-hosted sync | Runtime/documentation cleanup complete | Lockfile and generated-artifact audit completed on the promotion candidate; retain a follow-up source-wide audit during main maintenance. |
| 7. Real-device acceptance | Automated three-browser WebRTC full-mesh acceptance passed | Physical Android and laptop acceptance across offline/restart/reconnect and real network/NAT conditions. |
| 8. PWA Preview and Main release | Preview deployed; main promoted via PR #15 | Verify deployed PWA offline write, reload, restart, service-worker update and reconnection on the promoted main build. |

## Verified local recovery and P2P publication protocol

- Canonical shared-record writes and their durable P2P publication intents are committed in the same Dexie transaction in `hesab-local-first-v1`. Startup recovery transfers stable intents to the per-peer operation journal and removes the source intent only after successful handoff. No cross-database atomicity is claimed.
- The local recovery suite covers all 30 legacy shared keys, canonical empty records, tombstones for all 30 keys, missing mirrors, unreadable/blocked localStorage, quota errors, divergence, malformed legacy data quarantine, interrupted backup restore replay and retry, and transaction rollback.
- The two-device WebRTC suite covers durable sender/receiver restart, lost ACK, retry/backoff, idempotency, conflicts, and reload before peer-journal handoff. Domain coverage includes multi-record accounting, invoices/FIFO, purchase orders, cheques, parties, currencies, accounts, dye lots, installments, warehouse/BOM/subcontract, employees/cost centers/customs dossiers, financial supporting records and fiscal-year locks.
- `auditLogs`, `notifications` and `filterPresets` remain cloud metadata collections rather than direct P2P delta schemas; do not generate unsupported P2P intents for them. Device-local preferences and credentials remain local.

## Exact-head validation

- PR #261 head `627cf0ba8bda620842b6e7d1aeaceb3fea4d00ba`: Integration, Playwright and PostgreSQL passed.
- PR #262 head `98ccee08e1cf880c0cf10a0d276f4bbc4119a1b8`: Integration, Playwright and PostgreSQL passed.
- PR #263 head `dacaa2a2a8b4e37f4d2b2bfd45e2c4b2772acfd1`: Integration, both Playwright shards on retry, PostgreSQL and dependency audit passed.
- PR #267 documentation checkpoint head `3221e27994e74b1dcf73e0f43485afd47f1a9dde`: validate, both Playwright shards, PostgreSQL and audit all passed; merged as `bed223ac6d21a3a09eb0f150713f676a33e0fe2c`.
- Preview docs checkpoint PR #269 merged as `4a8b9aeb4a7bd56a7026ffeb7d8f89b49a9b4676`; deployed application code remains the previously verified `3e2bd285bd46d16f44798bef232ef9807f64a859`.

## Current pull requests

- [#15](https://github.com/mehranbakhtarani-gif/Hesab/pull/15): merged into `main` as `edd52833ab4866d182ccad379cba4eb2720787d3`.
- PRs [#261](https://github.com/mehranbakhtarani-gif/Hesab/pull/261), [#262](https://github.com/mehranbakhtarani-gif/Hesab/pull/262), [#263](https://github.com/mehranbakhtarani-gif/Hesab/pull/263), [#265](https://github.com/mehranbakhtarani-gif/Hesab/pull/265), [#266](https://github.com/mehranbakhtarani-gif/Hesab/pull/266), [#267](https://github.com/mehranbakhtarani-gif/Hesab/pull/267) and [#269](https://github.com/mehranbakhtarani-gif/Hesab/pull/269) are merged. PR #268 was closed without merging because its source branch history diverged from Preview.

**Post-promotion rule:** continue fixes directly on `main`. Physical-device P2P/network acceptance, deployed restore interruption acceptance and deployed-PWA offline/restart acceptance remain open and must be completed before declaring the release fully accepted.

---

# Hesab × Billion — Roadmap and Release Gates

## Execution policy update — 2026-12-25

- Physical-device acceptance for every phase is consolidated into the final publication/release gate. It is deferred while implementation proceeds; it is **not** counted as passed.
- Phase 3 automated browser/contract coverage is green on PR #246 head `c74c9c2fe3770109aca683cdb904881d5d9f7708` (two Playwright shards, TypeScript/unit/build validation, and PostgreSQL migration/idempotency checks). Phase 3 remains in progress for remaining automated recovery cases; physical quota/eviction/private-mode/restart checks remain in the release gate.
- Phase 4 work is proceeding on `feat/phase4-live-sync-acceptance`. The client contract now has targeted tests for authenticated snapshot, cursor pull, stable operation IDs on apply, and structured HTTP conflict errors. These tests are pending exact-head CI and do not replace authenticated live Supabase sessions.
- Phase 4 acceptance details: [PHASE4_LIVE_SYNC_ACCEPTANCE.md](docs/roadmap/PHASE4_LIVE_SYNC_ACCEPTANCE.md).


## Superseded historical checkpoint — 2026-12-25 (retained for audit)

**Integration branch:** `integration/final-main-merge-v2`  
**Latest integration commit:** `ad3d76d6961a1bd49ba689f12962f0461a424447`  
**Completed major phases:** 2 of 8. This is a phase count, not a weighted percentage. Do not reuse the obsolete 25/31 or 81% snapshot.

### Required architecture

The application has exactly three complementary data layers:

1. **Local-first:** each device owns an independent durable IndexedDB database. Reads and writes, including accounting mutations, must work offline without P2P or Supabase. The workspace remains gated until IndexedDB recovery/hydration is complete.
2. **P2P:** direct device-to-device synchronization. A business mutation must commit its local record and durable P2P publication intent together; receivers validate the authenticated sender, deduplicate, persist before ACK, and recover after restart.
3. **Supabase:** authenticated cloud synchronization and encrypted cloud backup/restore. Supabase is an additional layer, never a prerequisite for local reads, writes or startup.

P2P and Supabase are the only synchronization mechanisms. No LAN/self-hosted sync server or relay is part of the target. Device-local preferences such as `pinnedInvoices` remain local and must not enter the shared record contract.

### Eight major phases

| Phase | Current status | Acceptance still required |
|---|---|---|
| 1. P2P and local persistence foundation | **Complete** | Core durable local records, P2P identity, inbox/outbox and publication protocol are in place. |
| 2. Lifecycle v2 | **Complete** | Lifecycle/restart handling and durable retry foundations are in place. |
| 3. Local-first IndexedDB and recovery | In progress | Complete the recovery matrix across all shared domains, including interrupted startup, inaccessible localStorage, tombstones, divergence, quota and restart. Keep all offline reads/writes independent of cloud availability. |
| 4. P2P + Supabase live sync | In progress | Supabase live routes are enabled and deployed; authenticated login/snapshot/pull/apply round-trip and real-device retry/conflict acceptance remain open. |
| 5. Encrypted backup and restore | In progress | Implementation exists; authenticated upload/list/download/read-back, wrong-passphrase/tamper rejection and interrupted restore must pass against the live project. |
| 6. Remove legacy self-hosted sync | Runtime and documentation cleanup complete on Integration; final dependency/build-artifact audit remains | Confirm no legacy sync-only dependency or generated artifact remains. |
| 7. Real-device acceptance | In progress | Automated three-browser-context WebRTC mesh acceptance passed; physical Android acceptance across restart/retry, real networks, carrier NAT and offline transitions remains open. |
| 8. PWA Preview and Main release | Preview deployed; acceptance in progress | The configured `pwa/preview` branch is deployed at `226203bdd8549cd2436167bfe7e03dccda1a8aff`; interactive offline/reload/restart and release acceptance remain open. Main promotion remains blocked. |

### Latest verified implementation

- PR #239 was squash-merged into Integration as `93c6e347d507390fa2fca4a80f0074a0417e11d6`; PR #241 (roadmap/docs cleanup), PR #242 (three-device WebRTC browser test) and PR #243 (current checkpoint) were subsequently merged.
- Supabase Edge Function `hesab-shared-api` is deployed at version 12. Both initial bootstrap and retention-window reset use the atomic `hesab_shared_snapshot` RPC, which returns records and event cursor from one database snapshot.
- The previously missing shared-sync migrations are applied to the connected Supabase project. Legacy operation receipt hashes were reconstructed only where immutable events matched receipt keys, versions and order; all four retry checks returned their original receipts before removal of the device-local key.
- `pinnedInvoices` is excluded from the shared contract and the live cloud record/event stream. It remains a device-local preference. The 30 client shared keys match the IndexedDB shared-key map and the final PostgreSQL/RPC allowlists.
- Direct P2P uses explicitly validated business-record schemas plus the dedicated bank-reconciliation-session protocol. Bank-reconciliation sessions live in a separate IndexedDB meta namespace and are P2P-replicated plus included in encrypted backup, but are not yet part of the Supabase live shared-record API; decide and test whether cloud live sync is required. `auditLogs`, `notifications` and `filterPresets` are metadata collections in the Supabase shared contract, not direct P2P delta schemas; do not create unsupported P2P intents for them.
- Shared business initializers use safe defaults while IndexedDB hydration/recovery runs; the workspace is not released until the IndexedDB gate is ready. localStorage is retained for legacy migration/compatibility and device-local preferences, not as the shared-data source of truth.
- The Integration tree no longer contains the old mesh-node/LAN relay runtime. `server.ts` remains for unrelated application API functions and is not a sync relay.
- Automated three-device test `tests/e2e/p2p-three-device-webrtc.spec.ts` passed on PR #242 head `4bc9130a8c0d5c0f27873f9ac6065f21b80f8f3c`: all three browser contexts formed a full mesh, both receivers persisted the broadcast before ACK, both per-peer queues drained and no duplicate records appeared. The connected Supabase project currently has two devices with active sessions; the third device has no active session. Physical Android acceptance is still open.
- PR #240 merged Integration into `pwa/preview` with merge commit `226203bdd8549cd2436167bfe7e03dccda1a8aff`. The PWA build, base-path/asset verification, artifact upload and GitHub Pages deployment all passed (run [51714695520](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51714695520)). The deployed landing page is accessible at https://mehranbakhtarani-gif.github.io/Hesab/; interactive offline/restart acceptance is still required.
- The encrypted cloud-backup implementation exists, but the live backup catalog has no accepted restore point yet. A manifest unit test is not a substitute for an authenticated round-trip and restore test.

### Current pull requests and CI

- [PR #239](https://github.com/mehranbakhtarani-gif/Hesab/pull/239) — merged into Integration.
- [PR #241](https://github.com/mehranbakhtarani-gif/Hesab/pull/241) — merged; roadmap and obsolete LAN documentation updated.
- [PR #242](https://github.com/mehranbakhtarani-gif/Hesab/pull/242) — merged; three-device WebRTC browser acceptance test passed.
- [PR #243](https://github.com/mehranbakhtarani-gif/Hesab/pull/243) — merged; current checkpoint and Preview deployment status recorded.
- [PR #240](https://github.com/mehranbakhtarani-gif/Hesab/pull/240) — merged into `pwa/preview`; the Preview-specific branch history was preserved.
- [PR #15](https://github.com/mehranbakhtarani-gif/Hesab/pull/15) — Draft integration candidate to Main; do not merge.
- Exact-SHA validation, PostgreSQL migration, security audit and Playwright browser E2E passed on Integration commit `ad3d76d...`. PWA Preview deployment passed on exact Pages build version `226203bdd8549cd2436167bfe7e03dccda1a8aff` (run [51714695520](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51714695520)).

### Remaining release gates

1. Run interactive offline, reload, restart and service-worker acceptance on the deployed PWA at exact SHA `226203bdd8549cd2436167bfe7e03dccda1a8aff`.
2. Complete authenticated Supabase login plus snapshot/pull/apply and retry/conflict tests using real device sessions; do not expose session tokens or passwords.
3. Complete live encrypted backup upload/list/download/read-back, authorization, wrong-passphrase/tamper rejection and interrupted restore.
4. Finish the exhaustive local-first recovery and business-mutation matrix; preserve durable local writes when Supabase is unavailable.
5. Verify whether bank-reconciliation sessions must be included in Supabase live sync; they currently use the dedicated P2P/meta-store path and encrypted backup.
6. Run physical Android acceptance on three devices across restart/retry and real network/NAT conditions.
7. Finish release review. Keep PR #15 Draft until all gates pass.

**Release rule:** do not promote to `main` based only on successful CI or the existence of implementation code. Each gate requires acceptance evidence.

---

## Historical checkpoints (retained for audit; superseded by the current status above)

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


## Current pull-request state — 2026-12-25

- Integration: `ad3d76d6961a1bd49ba689f12962f0461a424447`.
- PRs #239, #241, #242, #243 and #240 merged; PR #15 remains Draft.
- Preview branch `pwa/preview` is deployed at `226203bdd8549cd2436167bfe7e03dccda1a8aff`; interactive deployed-PWA acceptance, authenticated Supabase round-trip, live encrypted backup/restore and physical three-device testing remain open.
- Main must remain unchanged until those acceptance gates are complete.
