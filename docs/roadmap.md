# Hesab × Billion capability integration roadmap

Working branch: `feat/atomic-p2p-commit`  
Integration PR: #94  
Scope: bring the required Billion accounting capabilities into Hesab. Existing Hesab business data is not a migration constraint and is not deleted.

## Implemented in the candidate

- Local-first business persistence with Dexie transactions and per-device IndexedDB storage.
- Symmetric three-device topology: two manager devices and one optional backup-only Supervisor; no mandatory laptop.
- Authenticated device identity, signed pairing challenge, manual offer/answer exchange and WebRTC DataChannel transport.
- Durable per-peer operation journal, immutable operation IDs, retry/ACK tracking and duplicate receive protection.
- Outbound P2P markers committed in the same Dexie transaction as canonical business records.
- Inbound operation markers committed atomically with the accepted business mutation, closing the crash window before ACK.
- Atomic multi-key `STATE_BATCH` application: validate and conflict-check the whole batch before committing; never partially apply a conflicting batch.
- Bounded WebRTC fragmentation using conservative DataChannel frame sizes; operations above the configured 16 MiB ceiling fail closed. The ceiling is measured in actual UTF-8 bytes and chunk boundaries preserve Unicode code points.
- Conflict detection and review for journals, invoices, cheques, inventory, FIFO, procurement, bank transactions, assets, accounts, currencies, HR, cost centres, imports, subcontracting, audit, notifications, voucher templates, petty cash, loans, dye lots, warehouse slips, BOM formulas, installments, receivables follow-up notes, pinned invoice references, company settings, invoice settings, fiscal-year locks and bank reconciliation.
- Full bootstrap snapshot sent to a newly paired peer, including bank reconciliation data. Offline paired peers retain their individual pending operations until acknowledged.
- State-only canonical mutations routed through the durable local commit/outbox path; device preferences and credentials remain local.
- Undo snapshots are scoped to only the canonical storage slices changed by the action. Undo commits only those slices atomically, avoiding accidental rollback of unrelated or newer peer changes; snapshots now include petty cash, import dossiers, dye lots, warehouse slips and installments where applicable.
- Fiscal-year closing now waits for the pre-close local snapshot export before posting the closing/opening journal batch.
- Supervisor restricted to backup and pairing settings. It cannot open operational dashboards, change business records through conflict controls, revoke peers or rotate manager identity keys.
- Per-device local backup-folder selection, local snapshots and encrypted file export/import.
- Client-side AES-256-GCM backup encryption with PBKDF2-SHA-256 (310,000 iterations for new envelopes). New exports fail closed if WebCrypto is unavailable; legacy XOR envelopes remain import-readable only and are never generated.
- Private Supabase Storage bucket `hesab-encrypted-backups`; only encrypted AES-GCM envelopes are accepted. The deployed Edge Function (version 9) handles backup upload/download and rejects legacy live-sync actions.
- Bank reconciliation import, matching, duplicate/ambiguous/unmatched review, durable storage, backup/restore and P2P replication. Receivables follow-up notes are included in the shared-record model, durable P2P outbox, and full backup/restore validation.
- Legacy cloud login gate removed from normal app startup; the workspace opens locally. Supabase connection is optional for local-first and P2P operation, and can be enabled explicitly for cloud shared-record synchronization and encrypted backup/restore.

## Acceptance gates still open

- **Latest validated candidate `c9f44c44f601330829314923d45840de46209b7d`:** TypeScript validation passed; unit tests passed; production PWA build passed; **49/49 Playwright Chromium checks passed**. The complete Quality Gates and Browser E2E GitHub Actions jobs both completed successfully on this exact head. This is CI validation, not physical-device acceptance.
- **Mutation-handler audit:** 101 `commitAuditedStorageBatch` call sites now cover shared business changes, settings, notifications and local-only audit routes across invoice, journal, cheque, bank, payroll, FIFO, warehouse, fiscal-close, procurement, reset, snapshot and related paths. The seven formerly separate `appendAudit` routes were migrated to a local-only replayable journal. Their local values are committed with the audit event in one IndexedDB transaction and replayed at startup if a crash interrupts localStorage mirroring. Local preferences, credentials, operator secrets and offline-queue metadata remain excluded from P2P payloads. Snapshot restore appends its restore event to restored audit history in the same durable restore batch. The standalone `appendAudit` writer has been removed. A source scan found and fixed direct notification, company/invoice-setting, filter preset, selective-reset, template, pin, petty-cash, recurring-voucher, subcontract, warehouse, BOM, installment and snapshot mutations; the final independent review and real-device acceptance gates remain open.
- **Undo regression fixed:** previous undo payloads could restore unrelated journal/invoice/cheque arrays and omit operational records. Snapshots now carry only changed slices, and a tested helper builds an exact durable restore batch. This prevents a local undo from replacing newer unrelated peer data.
- Fiscal-year close now awaits creation of the pre-close snapshot before committing the closing and opening entries.
- Snapshot restore and deletion require explicit confirmation; Time Machine closes only after a successful restore. JSON/plain/encrypted file restore now also asks for confirmation before replacing selected business data. Cloud and folder restore already have their own confirmation prompts.
- **Restore/tombstone behavior remains an explicit acceptance issue:** generic backup import filters records whose IDs have local P2P deletion tombstones. This prevents stale peer operations from resurrecting deleted records, but means an older backup may not reintroduce a record deleted after that backup was made. Do not silently clear tombstones during restore; a deliberate cross-device restore/re-create protocol needs its own design and regression tests.
- Backup restore now commits restored durable records, reconciliation metadata, P2P restore options and the restore audit event together. The event is appended to the restored audit history within the same durable batch. Verify live cloud backup upload/download/restore in the deployed HTTPS PWA with the workspace password and backup passphrase. New exports must be AES-GCM only; the Supabase bucket is private and browser clients do not receive direct Storage permissions.
- Test on the two manager Android phones and the Supervisor device: initial pairing, full bootstrap, concurrent edits, offline edits, reconnect, duplicate delivery, restart/retry, conflict review and restore.
- A hands-on acceptance checklist is available at `docs/DEVICE_ACCEPTANCE_CHECKLIST.md`. Physical device/carrier tests and a real authenticated Supabase backup round-trip still require the user's devices and workspace backup credentials; the live private bucket is currently empty.
- Validate domestic-only network behavior on the actual mobile carriers. No ICE server is bundled by default: host candidates may work on the same LAN, while separate NATs require a domestically reachable STUN service. Some restrictive/symmetric NAT pairs require TURN, which is intentionally not deployed in this serverless direct-P2P design.
- **Source-level registry audit passed:** all 32 canonical shared storage keys match the direct P2P allowlist exactly and map one-to-one. Of these, 31 are covered by App state persistence effects; receivables follow-up notes use their explicit durable P2P commit handler. Device-only role, operator, AI model, snapshot, offline-queue and user-preference state remains outside the shared-record registry. The exhaustive action-handler trace for every UI mutation is still open.
- Verify that large real-world datasets remain below the current 16 MiB per-operation transport ceiling.
- Verify the deployed PWA startup and navigation on real Android browsers; do not treat a successful build as device acceptance.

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

- PR #92 WebRTC foundation and LAN removal has been merged into `integration/final-main-merge-v2`.
- PR #93 durable per-peer operation journal is under exact-head CI validation.
- PR #94 atomic local + Supabase + P2P commit path is under correction and exact-head CI validation; it must not disable Supabase live sync.
- PRs #99–#102 extend lifecycle-v2 receive, persistence, sender emission and resolution. Preserve their dependency chain.
- The Supabase shared-sync API remains enabled as the cloud synchronization path alongside P2P; encrypted Supabase Storage backup/restore remains enabled. Both use the same local-first canonical records and conflict-safe semantics.
- Local-first persistence remains mandatory regardless of the state of either synchronization path.

## Acceptance invariants

- Disconnecting internet, P2P and Supabase must not prevent local reads or writes.
- A successful write must exist in the device's durable local database after reload.
- Sync failure must leave a durable pending operation, not roll back a committed local business record.
- Receiving a duplicate operation must not duplicate business records or accounting entries.
- Conflicting edits must be preserved for deterministic/domain-safe resolution; arrival order alone is not a resolution policy.
- No LAN PostgreSQL, Docker host, NAS or always-on laptop is required.


## Latest audit-log integrity update (2026-12-20)

- Critical business mutations persist their audit event in the same IndexedDB durable batch as the canonical record changes through `commitAuditedStorageBatch` (101 call sites at the latest source scan).
- Backup restore uses the restored audit history as its base and atomically appends the restore event alongside restored business records and reconciliation metadata.
- The cash-shift close flow awaits its durable journal callback before showing success.
- The seven device-local audit routes have been migrated to the local-only durable journal described above; the standalone `appendAudit` writer has been removed. Audit coverage is materially improved, but the exhaustive mutation-handler trace remains open.
- PR #94 remains Draft and unmerged. The `pwa/preview` branch now points to the current PR candidate; its prior branch state is preserved in `pwa/preview-backup-before-c680-20261220`. The published GitHub Pages URL still requires a live-browser smoke test before it can be called verified.


## Preview deployment verification (2026-12-20)

- GitHub Pages deployment completed successfully for commit `8263738cdf03f5dd7f12e23dc4fb4b88223b0767`; the deploy job reported Pages deployment success and emitted the expected preview URL.
- The published URL returned the Persian Hesab/Billion accounting application title and JavaScript-rendered dashboard content (ledger, procurement, inventory/FIFO and treasury sections). No splash-only or blank-page response was observed in this content extraction check.
- This is a published-page/content-render check, not a live interactive browser acceptance test. Click flows, login, persistence, mobile layout and offline behavior still require Playwright/real-browser or physical-device validation.
- The external live-browser automation could not start because its separate wallet balance was negative; no claim of interactive browser verification is made.


## Device-local audit path review — superseding update (2026-12-21)

- The earlier review below is superseded by the atomic local-journal implementation documented in the latest audit-log integrity update above.
- The seven device-local audit routes now commit their local-only journal entry and shared audit event together in one IndexedDB transaction, with startup replay for interrupted localStorage mirroring.
- Local values, credentials, operator secrets and offline-queue metadata remain excluded from P2P payloads.
- The standalone non-transactional `appendAudit` writer has been removed.
- The exhaustive trace of every UI mutation handler remains an open acceptance gate. Do not treat the seven-site migration as proof that all UI mutation paths have been audited.

## CI validation — 2026-12-21

- Candidate `f5b4e4eb0e289f264123a560b9a6ec0936d0ddb2`: Candidate quality gates and Google Chrome browser checks both completed successfully.
- [Quality gates](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50691243971) and [Chrome browser checks](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50691243982) are the recorded runs for this candidate.
- Physical-device acceptance and authenticated live backup/restore remain outstanding.

## Follow-up audit and WebRTC browser simulation — 2026-12-21

- The Playwright workflow is pinned to Ubuntu 24.04 after the Ubuntu 26.04 Chrome dependency installer failed before tests started with a 403 from packages.microsoft.com.
- A three-context browser simulation now uses the application's WebRTC transport, durable peer-operation journal, and delivery flusher. It covers concurrent divergent edits, a dropped peer, queue persistence across closing/reopening the sender, reconnection, resend, and ACK cleanup.
- The simulation exposed and fixed a stale WebRTC close callback that could remove a replacement session for the same peer.
- The latest recorded Chrome run passed all 50 existing browser checks and the added three-peer simulation. This verifies same-runner direct connectivity; it does not verify separate NATs, carrier networks, TURN, or physical phones.
- A follow-up mutation audit found that operator activation changes bypassed the local durable audit path. That handler now commits its local-only operator state and audit event together before updating React state.
- The retry action calls the durable peer outbox flusher and reports a successful send only when at least one operation was sent; legacy queue entries are no longer marked synced without a P2P ACK. The drawer now displays pending durable outbox operations and their awaiting peer ACKs. Its old clear-synced control has been removed; legacy conflicts remain available for review.
- The exhaustive action-handler trace remains open beyond this fixed operator toggle and the legacy queue controls; do not claim complete mutation audit coverage yet.

## Durable outbox retry correction (2026-12-21)

- The offline drawer retry action now invokes `flushDurableMeshOutbox()` and distinguishes sent operations, no eligible operations, and send errors. It no longer marks legacy queue entries as synced or plays a success cue without a send.
- Candidate `f917b8b4da21c96db9adb7d74063891bb40e0c53`: Candidate quality gates and Google Chrome browser checks, including the three-device WebRTC simulation, completed successfully.
- The legacy queue display/clear behavior and full UI mutation-handler audit remain open. Local typecheck could not run in the Android shell because project dependencies are not installed; GitHub CI installed dependencies and passed.
- The drawer now reads pending durable outbox rows, refreshes while open, and displays the peers still awaiting ACK. Legacy clear-synced controls were removed, and the compatibility metadata writer no longer treats browser online status as a peer ACK.
- Candidate `e44af94cbce74d3bc825faae72006d800d77fc80`: quality gates and Chrome browser checks, including the three-device WebRTC simulation, completed successfully.

## Direct UI mutation follow-up (2026-12-21)

- The source trace found direct shared-state updates in the mark-all-notifications-read action and invoice currency-display setting. Both now await `commitAuditedStorageBatch` before updating React state.
- Selective invoice, journal and company/invoice-setting resets now commit each related group atomically with an audit event and update the UI only after success.
- Local snapshot deletion now uses the replayable local-only audit journal.
- The header's pending count now comes from unacknowledged per-peer outbox deliveries rather than the legacy offline queue metadata.
- The explicitly confirmed full demo reset still intentionally clears business data, snapshots, peers and audit history. It now waits for pending commit/application work, closes active peer channels, and awaits clearing the local-first database, vault, and P2P journal before restoring demo state. The browser simulation verifies that canonical records and the durable outbox are cleared.
- The remaining settings, filter-preset, peer-conflict, and local-device mutation routes now use audited commits. Rapid company and invoice-setting field changes merge through refs before queued commits so one field does not overwrite another.
- Candidate `f35312e0c5fea78eb9bc44df9c5b7fa07693c49a` passed Candidate quality gates. Its Chrome workflow was cancelled before tests began, so a fresh browser run is required for this exact head.


## PR #94 CI snapshot — 2026-12-21

- Current candidate head: `02cb5afb1fe0c32b91d076c9997975c9d8f89c91` on `feat/atomic-p2p-commit`.
- GitHub Actions Candidate quality gates passed for this head on both push (run [50858215474](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50858215474)) and pull_request (run [50858227699](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50858227699)).
- Google Chrome browser checks passed for this head on push (run [50858215458](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50858215458)). The duplicate pull_request-triggered browser run [50858224091](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50858224091) was cancelled; this is not a failing test result. Treat the successful push-triggered run as the browser result for this head.
- PR #94 has no submitted reviews yet and remains open/draft. The latest automated green checks do not replace independent code review.
- Next engineering gate: finish the independent exhaustive UI mutation-handler trace and add focused regression coverage for any remaining direct state writes. Then complete authenticated encrypted-backup round-trip and physical two-manager-device acceptance. Do not mark the roadmap production-ready until those external acceptance gates pass.

## Atomic Undo regression and focused mutation trace — 2026-12-21

- Candidate `a9fd7d25894e3f3b56dcbd6575da7d5f38f835c0` passed both GitHub Actions workflows: [Candidate quality gates](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50871439399) and [Google Chrome browser checks](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50871439490).
- The Undo path now restores only the captured canonical slices through `commitAuditedStorageBatch`, so the restored values and the `بازگردانی عملیات` audit event are committed together before React state changes.
- Added a clean-browser Playwright regression for finalizing a journal and undoing it. The test verifies the journal returns to draft in IndexedDB and that the durable audit log contains the Undo event. This test is intentionally separate from the IndexedDB failure-injection test; failure injection must not contaminate the normal UI flow.
- Focused trace reviewed journal edit/reversal, invoice posting and linked FIFO/journal writes, backup import and snapshot restore, company/invoice settings, filter presets, snapshot deletion, selective reset, bulk finalize, journal renumbering, and purchase-order create/approve/order/cancel/receive. These inspected command paths use audited durable commits before publishing the corresponding React state.
- Peer bootstrap and peer conflict resolution remain intentionally distinguished from ordinary local business commands: bootstrap is a durable state transfer, while accepted conflict resolutions use audited commits. Full demo reset remains an explicit destructive recovery operation that intentionally clears audit history; do not silently change its retention semantics.
- This is a focused review, not closure of the exhaustive UI mutation-handler audit. Continue tracing all user-facing module callbacks and direct state writes, then add regression tests for any uncovered command path.
- Next gates remain authenticated encrypted-backup round-trip and physical two-manager-device acceptance. CI green does not establish carrier/NAT reachability or production readiness.


## Atomic business mutation follow-up — 2026-12-21

- Candidate `2612c82bd6edfb996cc9b9c6a282ec71dd4565dd` passed Candidate quality gates (run [50873217595](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50873217595)) and Google Chrome browser checks (run [50873217503](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50873217503)). The Chrome job completed both the browser E2E suite and the three-device WebRTC simulation successfully.
- The Undo regression now verifies a finalized journal returns to draft and the durable audit log records the restore action.
- Bank reconciliation save now prepares its metadata and backup payload, then commits the session metadata, audit event and P2P outbox in one audited durable transaction. In-transaction validation rejects stale session snapshots, malformed metadata and voucher assignments already owned by another session.
- Receivables follow-up-note creation now routes through the App-level audited durable commit handler; the component no longer writes durable storage directly.
- These fixes close the specific mutation paths above; they do not close the exhaustive UI mutation-handler audit. Continue tracing all user-facing module callbacks and direct state writes, with regression coverage for each uncovered path.
- PR #94 remains Draft and unmerged. Next gates remain the exhaustive mutation audit, authenticated encrypted-backup round-trip, and physical two-manager-device acceptance. The three-context CI simulation does not establish separate-carrier/NAT connectivity or physical-device acceptance. Do not mark the candidate Production Ready.


## Encrypted backup browser round-trip and audit continuation — 2026-12-21

- Candidate `97349e58d5300cc04e8d53de468cc2e34e747e4f` moved active-role changes onto an audited durable commit: role and user preferences are persisted together, and React state changes only after the commit succeeds. A Playwright regression verifies the persisted role and audit event.
- Candidate `1ef1c3ae9e131bfbcdcb7ccf28a866b7f0928b06` adds a browser-level encrypted backup round-trip: export a full AES-GCM backup through Settings, load it into a clean browser context, decrypt and restore it, then verify the restored company record and durable restore audit event.
- For exact head `1ef1c3ae9e131bfbcdcb7ccf28a866b7f0928b06`, Candidate quality gates passed (run [50888292231](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50888292231)) and Google Chrome browser checks passed (run [50888292474](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50888292474)). This confirms the automated browser export/import/decrypt/restore path, not authenticated live Supabase upload/download or physical-device acceptance.
- The mutation-handler audit remains open. Continue tracing user-facing callbacks and direct writes across all modules; distinguish business commands from hydration, peer replication, restore, local preferences and the explicit full demo reset. Add focused regression tests for each newly identified business mutation path.
- Remaining release gates: complete the exhaustive mutation-handler trace and independent review; test authenticated encrypted cloud backup upload/download/restore; perform physical two-manager-device and Supervisor acceptance across the target mobile networks, including pairing, bootstrap, concurrent/offline edits, reconnect, retry/ACK, restart and conflict resolution. PR #94 remains Draft and unmerged. Do not mark the candidate Production Ready.

- Commit `ec71fc29bfb3ea85d9d3186dbb2c49d975e2292c` makes the encrypted-backup tamper regression deterministic by changing the first ciphertext character to a guaranteed-different Base64 character. Both PR checks passed for this exact commit: [quality gates](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50889799212) and [Chrome browser checks](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50889799384).


## Mutation-handler trace continuation and cloud-backup test boundary — 2026-12-22

- Candidate head reviewed: `9adfe1d515ff62926e124bf9b6e2d35914e4d959`. Both pull-request workflows completed successfully for this exact head: Candidate quality gates (run [50890554398](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50890554398)) and Google Chrome browser checks (run [50890554202](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50890554202)).
- Continued the App-level callback trace across inventory, treasury/cheques, bank transactions, fixed assets, import dossiers, subcontracting, petty cash, recurring vouchers, bank loans, fiscal-year close, dye-lot rework, warehouse slips, BOM production, installments and mobile quick-entry actions. The inspected business mutations route through `commitAuditedStorageBatch` before updating React state; no new uncovered direct business-state writer was confirmed in this pass.
- Specifically verified that import-dossier clearance commits dossier status, inventory, FIFO layers, movements, journal and audit in one batch; normal and quick warehouse-slip issuance similarly commit the slip and any FIFO/inventory/movement effects together. Return slips validate original allocation provenance and prior returns before restoring FIFO layers.
- Reviewed the primary module components (`AssetsWorkspace`, `OperationsWorkspaces`, `InventoryWorkspace`, `PartiesWorkspace`, `LedgerWorkspace`, and `AiAssistantModal`): these components do not directly invoke durable storage writers; persistence is delegated to App-level command callbacks. The exhaustive audit remains open pending broader trace of all UI entry points and independent review.
- Cloud backup currently has client-side AES-GCM envelope checks, authenticated workspace-session requests, a private Supabase bucket and server-side envelope validation. Existing `sharedSync.test.ts` upload/download tests mock `fetch`; they verify request shape and authorization header behavior but do not execute the deployed Edge Function, Supabase Storage, real session revocation/authorization, or a cloud download-decrypt-restore round trip. This is a material integration-test gap, not an accepted cloud-backup gate.
- PR #94 remains Open/Draft and unmerged. Remaining gates: finish independent mutation-handler review; add authenticated integration coverage against a disposable Supabase environment (upload, download, wrong/revoked session rejection, tampered envelope rejection, decrypt and restore); then complete physical two-manager-device and supervisor acceptance. Automated three-context simulation is not physical network acceptance. Do not mark Production Ready.


## Reset semantics and cloud-integration harness review — 2026-12-22

- Reviewed the full-reset UI and App handler. The Settings action explicitly warns that local records, snapshots, sync queues and device pairings are irreversibly cleared; the handler drains pending commit/peer queues, closes peer connections, clears the local database, IndexedDB vault and peer-operation journal, then reseeds demo state. It also resets the in-app audit log to the initial demo entries. This is an intentional destructive demo reset path, not a routine business mutation; no retention behavior was changed without an explicit product requirement. Before production use, decide whether audit history must be exported or retained outside the resettable local store.
- Reconfirmed that the existing cloud-backup tests in `sharedSync.test.ts` replace global `fetch` and do not contact Supabase. The repository has no `supabase/config.toml` or package-level integration-test script at the reviewed head, so a local disposable Supabase test harness is not currently configured. Do not count the mocked tests or a skipped environment-gated test as authenticated cloud integration acceptance.
- The next cloud gate requires an explicitly provisioned disposable Supabase project (or a fully configured local Supabase stack), test device credentials/session provisioning, and a cleanup strategy for the singleton encrypted-backup object. The test must prove upload/download equality, revoked-session rejection, malformed/tampered envelope rejection, and client-side decrypt/restore with audit verification. No cloud integration pass is claimed in this review.
- Exact candidate head `7212373dd542bfb7cbad15ac31252a85ae4fd7d0` passed Candidate quality gates (run [50894115041](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50894115041)) and Browser E2E (run [50894114870](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50894114870)). PR #94 remains Open/Draft and unmerged. Exhaustive mutation audit, authenticated cloud-backup integration and physical two-manager-device acceptance remain release blockers.


## Mutation-handler audit and CI rerun verification — 2026-12-22

- Rechecked the exact candidate head `6b1e215f14f7d6c43985c13f8fd5eae463dde1ac`. The rerun of Candidate quality gates completed successfully (run [50897002352](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50897002352)); TypeScript validation, unit tests and production PWA build all passed. Google Chrome browser checks also completed successfully (run [50897002311](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50897002311)). Both workflows had previously been cancelled before executing their steps; these successful reruns supersede that incomplete attempt.
- Continued source-level tracing of company settings, invoice settings, saved filter presets, local snapshot create/delete/restore, selective resets, journal update/reversal, role/operator switching and backup import. The inspected user-command paths use `commitAuditedStorageBatch`; snapshot restore delegates to the audited backup-import path. Selective resets atomically commit the selected records and audit event before changing UI state. No new confirmed unaudited business mutation was found in these handlers.
- Reviewed App-level direct persistence boundaries. Remaining direct `commitDurableStorageBatch` paths are used for automatic fallback mirroring, inbound peer operation/delta application and initial peer snapshot transfer; they are replication/persistence infrastructure rather than ordinary user-facing business commands. Direct localStorage writes in the App are limited to UI presentation preferences or follow-up-note mirror application during inbound synchronization. The automatic persistence fallback remains a boundary to keep in scope for the independent audit; this pass does not claim the full mutation audit is exhaustive.
- Reviewed current GitHub Actions workflows and package scripts. The candidate quality workflow runs TypeScript, unit tests and PWA build; the PostgreSQL workflow validates database migrations against a disposable PostgreSQL service, not the Supabase Edge Function or Storage API. No authenticated Supabase cloud-backup integration workflow or package integration-test command is configured. The cloud upload/download/authorization/restore gate therefore remains untested against a real disposable Supabase environment.
- PR #94 is still Open/Draft, with the verified head unchanged and no merge. Remaining release gates: independent completion of the exhaustive mutation-handler audit; authenticated Supabase encrypted-backup upload/download, revoked-session and tamper rejection plus decrypt/restore verification; and physical two-manager-device acceptance. Do not mark Production Ready.


## Period-close checklist persistence boundary — 2026-12-22

- Continued component-level writer scan across the remaining workspace/modal components. No direct component calls to the durable storage writers or audited commit helper were found in the inspected workspace set; business writes are delegated through App callbacks.
- One intentional local-only write remains in `src/components/PeriodCloseModal.tsx`: the manual period-close checklist toggles are stored under `hesab_period_close_signoff_<fiscalYear>` in this device's `localStorage`. The component labels this local sign-off optional. It is not a shared business record, is not added to the audit log, and is not replicated through P2P.
- The actual fiscal-year lock is separate: the App callback commits `lockedFiscalYears` with `commitAuditedStorageBatch` before updating React state. Thus the local checklist must not be interpreted as the authoritative approval or evidence of the fiscal-year lock.
- Product decision remains open: if checklist ticks are intended as formal manager sign-off/evidence, replace the local-only preference with an explicitly attributed, durable, audited record and define whether/how it replicates between managers. No behavior was changed without that requirement. If they remain a convenience checklist, clarify the UI that its state is device-local and not an approval record.
- The component scan is broader but does not close the exhaustive mutation-handler gate; the fallback persistence path and every state mutation entry point still require independent review.


## Persistence-fallback trace and latest candidate CI — 2026-12-22

- Exact candidate code head reviewed: `98e23cd46d22830fac742ea317007eeebeeae6b3`. Both PR checks completed successfully for this head: Candidate quality gates (run [50898702297](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50898702297)) and Google Chrome browser checks (run [50898702322](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50898702322)). The UI-only clarification in `PeriodCloseModal` therefore has passing automated quality and browser checks.
- Traced `persistDomainKey` and every App-level state persistence effect. For keys in `SHARED_STORAGE_KEY_MAP`, the fallback compares the current serialized state with the durable record and performs a non-audited durable/P2P commit only when they differ; this is intentionally a fallback for state-only updates and tombstones, so it remains a potential audit escape hatch if a user-facing business handler changes state without its own audited transaction.
- Cross-checked post-initialization setters for the reviewed shared business records against their user-command handlers. The inspected invoice issuance path includes invoice, inventory, FIFO, movement, journal and invoice-sequence settings in one audited batch; cheque lifecycle/create/update/bulk import, bank transaction entry, fixed-asset depreciation/disposal, currency-rate updates, fiscal-year locking, corrective invoice issuance, role/operator changes and selective resets likewise commit through the audited handler before React state changes. A static setter-to-nearby-commit scan found no additional unaccounted user-facing business setter in this pass; hydration, inbound peer replication/conflict application, backup restore, undo and the explicit destructive demo reset were treated as separate infrastructure/restore paths. This is a bounded source trace, not proof that every UI entry point has been independently reviewed.
- No code behavior was changed in this audit pass. The fallback is not being removed or blanket-wrapped in audit events: doing so would incorrectly audit replication, hydration, local preferences and other non-command state. Continue the independent review by mapping each remaining callback and its state setters to the exact durable transaction, with focused tests wherever a mismatch is found.
- PR #94 remains Open/Draft and unmerged. Remaining release gates: independent completion of the exhaustive mutation-handler audit; authenticated Supabase encrypted-backup upload/download, revoked-session and tamper rejection plus decrypt/restore verification against a disposable environment; and physical two-manager-device acceptance. Three-context CI simulation is not physical network acceptance. Do not mark the candidate Production Ready.


## Cash-shift close atomicity regression — 2026-12-22

- Candidate code commit: `e512bbf49724fea2fed1e6723813d9ec1f113761`.
- The cash-shift close flow previously persisted an adjustment journal through one callback and then persisted the Z report/audit event through a separate callback. A failure in the second step could leave a journal without its corresponding Z report.
- The flow now prepares the optional adjustment journal in memory and delegates the journal, Z-report local value and audit event to one App-level `commitAuditedStorageBatch`. React journal state and P2P broadcast occur only after that durable batch succeeds. Missing adjustment-account feedback is shown after the Z-report commit and does not imply a journal was posted.
- Added a Chrome Playwright regression that closes a shift and verifies the Z report, optional adjustment journal and audit event are all present, with no page errors.
- For exact code head `e512bbf49724fea2fed1e6723813d9ec1f113761`, Candidate quality gates passed (run [50901914642](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50901914642)) and Google Chrome browser checks passed (run [50901914627](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50901914627)). TypeScript, unit tests, production PWA build and browser E2E all completed successfully.
- This closes the identified cash-shift multi-write gap only. The exhaustive mutation-handler audit remains open; authenticated Supabase backup integration and physical two-manager-device acceptance remain release blockers. PR #94 remains Open/Draft and unmerged. Do not mark the candidate Production Ready.


## Legacy mutation-queue retirement and follow-up audit — 2026-12-22

- Candidate code head: `e11e37257eaf59449d2f2d988fe81e42aa0c5c91`.
- Removed all 15 remaining App-level calls to the legacy `recordOfflineMutationAndBroadcast` helper and deleted the now-unused helper. The affected handlers already commit their canonical business records, audit event and eligible P2P outbox rows through `commitAuditedStorageBatch`; the extra helper created a second, non-durable legacy queue item after success and re-ran fiscal-period checks after the durable commit.
- Exact-head Candidate quality gates passed (run [50906200164](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50906200164)); Google Chrome browser checks passed (run [50906200281](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50906200281)), including the three-context WebRTC simulation. This is CI evidence only, not physical-device acceptance.
- A follow-up scan of the primary workspace/modal component set found no direct durable-storage writes in those components. The period-close checklist remains a documented device-local convenience preference; the authoritative fiscal-year lock is still committed through the audited App handler.
- This pass closes duplicate legacy queue writes in the inspected App handlers, not the exhaustive mutation-handler audit. Independent handler-by-handler review, authenticated Supabase backup integration and physical two-manager-device acceptance remain open. PR #94 remains Open/Draft and unmerged. Do not mark Production Ready.


## Initial peer-pairing snapshot coverage audit — 2026-12-22

- Code commits: `674e65de4cdd2090216631d6f61f5a072311f075` and `26096c14a3f8fe5f5098e2b3564c36e13b61334f`.
- Compared the canonical `SHARED_STORAGE_KEY_MAP` against the initial `handlePeerPaired` durable snapshot. The audit found that `followupNotes` and `pinnedInvoices` were omitted from the initial peer snapshot even though both are shared business data and are present in the full backup snapshot. Both keys are now included in the targeted initial-pairing batch; bank reconciliation remains transferred through its explicit `extraP2PChanges` path.
- Cross-checked the same shared-key inventory against the inbound STATE_BATCH apply map, single-key STATE_DELTA handling, batch conflict-resolution local snapshot, single-key conflict-resolution handlers, and JSON backup restore mapping. The static inventory comparison found no additional missing shared key in those inspected maps. This is a source-coverage audit, not a substitute for a focused end-to-end first-pairing assertion or physical device test.
- Exact code head `26096c14a3f8fe5f5098e2b3564c36e13b61334f`: Candidate quality gates passed (run [50909523248](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50909523248)); Google Chrome browser checks passed (run [50909523291](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50909523291)).
- PR #94 remains Open/Draft and unmerged. Remaining release gates: exhaustive mutation-handler audit with focused regression coverage; authenticated Supabase encrypted-backup upload/download, revoked-session and tamper rejection plus decrypt/restore verification against a disposable environment; and physical two-manager-device acceptance. Three-context CI simulation is not physical network acceptance. Do not mark the candidate Production Ready.


## Session revoke hardening and warehouse rollback regression — 2026-12-22

- Exact candidate head: `c9f44c44f601330829314923d45840de46209b7d`.
- Hardened shared-device logout: the local session token is cleared only after the server confirms revocation. If the server request fails, the token remains available for a retry instead of silently abandoning a potentially active server session.
- Hardened device-session replacement and server logout: failure to revoke the previous session now rejects replacement; a failed logout revocation returns an explicit server error. Audit-event insertion after a successful revocation remains best-effort so an audit-storage issue cannot turn a completed revoke into a misleading logout failure.
- Added unit/static contract coverage for local-token retention on revoke failure and token clearing only after successful server confirmation.
- Added a warehouse-return lifecycle failure-injection E2E: simulated IndexedDB failure must roll back inventory, FIFO layers, slips and movements while preserving the form and showing an error.
- Exact-head PR checks passed: Candidate quality gates run [50913651218](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50913651218) (TypeScript validation, unit tests and production PWA build) and Google Chrome browser checks run [50913651044](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50913651044) (Chrome browser checks and three-device WebRTC simulation).
- This validates automated paths only. The exhaustive mutation-handler audit remains open; authenticated Supabase backup upload/download, revoked-session and tamper rejection plus decrypt/restore verification against a disposable environment remain untested; and physical two-manager-device/carrier acceptance is still required. PR #94 remains Open/Draft and unmerged. Do not mark the candidate Production Ready.


## Tombstone-safe backup restore regression — 2026-12-22

- Exact candidate code head: `35173f13936778f7a7fb6948f86c5eb2c105a5cd`.
- Fixed a restore-state divergence in `handleImportBackup`: durable restore values were filtered against local P2P deletion tombstones, but React state was subsequently hydrated from the unfiltered backup snapshot. Persistence fallback could therefore reintroduce a tombstoned record into IndexedDB and the P2P outbox. All post-commit state setters and the follow-up-note update event now use the filtered `durableValues` committed by the restore transaction.
- Extracted the tombstone filtering logic into the pure `filterRecordsByTombstoneIds` helper and added a regression proving that deleted records stay excluded while unrelated records and legacy/malformed rows retain the established compatibility behavior.
- Related commits: `065dd65734dff1cffe2a1fda7fdb4c72dd5c72a2` (restore state uses committed filtered values), `1eb9ef50b1d24864b08d745e590affef3d68d49a` (pure tombstone filter helper), and `35173f13936778f7a7fb6948f86c5eb2c105a5cd` (focused regression test).
- Exact-head Candidate quality gates passed: [run 50917308387](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50917308387). Google Chrome browser E2E and the three-device WebRTC simulation also passed: [run 50917308476](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50917308476).
- These are automated CI results, not physical-device acceptance. The tombstone fix prevents this restore path from resurrecting locally tombstoned records; it does not define a deliberate cross-device restore/re-create protocol. Keep the exhaustive mutation-handler audit, authenticated Supabase backup upload/download/revocation/tamper/decrypt/restore integration, and physical two-manager-device/carrier acceptance open. PR #94 remains Open/Draft and unmerged. Do not mark the candidate Production Ready.



## Bootstrap tombstone snapshot propagation — 2026-12-22

- Exact candidate code head: `6253aff1554502a6222039a362a3deec10bf4811`; preceding implementation commits: `6f3db18537e43f46b8152f7014a663338a21883b` and `74cf43328c155b99421ab4730f7e325cd0d37989`.
- Extracted `attachMeshTombstoneSnapshot` as a pure helper in `src/data/meshSync.ts`. Bootstrap packet handling now uses it to attach each source-device tombstone to the matching storage-key change before the initial snapshot is applied on the paired device.
- Added a regression in `src/data/meshSync.test.ts` proving that a bootstrap tombstone is attached only to its matching change, the resulting batch remains valid, a stale deleted employee record is dropped while an active record is preserved, and an empty tombstone snapshot is a no-op.
- Exact-head Candidate quality gates passed: [run 50920018225](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50920018225). TypeScript validation, unit tests and production PWA build all succeeded.
- Exact-head Google Chrome browser checks passed: [run 50920017870](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50920017870). The browser suite reported 55 passed and 1 skipped; the separate three-peer WebRTC simulation passed (1/1).
- This verifies automated bootstrap tombstone handling and simulated transport only. It does not prove physical device pairing, carrier/NAT reachability or real Supabase backup integration. Continue the exhaustive mutation-handler audit, authenticated Supabase upload/download/revocation/tamper/decrypt/restore integration, and physical two-manager-device acceptance as release blockers. PR #94 remains Open/Draft and unmerged; do not mark the candidate Production Ready.



## Newly identified release blocker: Undo versus persisted P2P tombstones — 2026-12-22

- Audit of `handlePerformUndo` in `src/App.tsx` confirms it restores the prior canonical values through `commitAuditedStorageBatch`, then updates React state after the durable commit.
- P2P tombstones are persisted under `peerTombstone:<storageKey>:<recordId>` by `commitDurableStorageBatch`. The inbound P2P paths call `filterP2PTombstonedRecords`, which filters by tombstoned identity before merging. Bootstrap also exports the tombstone snapshot.
- The current Undo path has no explicit tombstone-retraction / record-restoration marker. Therefore, after undoing a deletion, an older tombstone can still filter the restored record from a peer's inbound payload or be re-exported in a later bootstrap snapshot. This is a source-level confirmed gap; no regression test currently proves delete → undo → peer convergence.
- Required fix: introduce an explicit, versioned restoration operation (or equivalent causally ordered tombstone supersession) that is committed atomically with the restored canonical row and audit event, propagated to peers, and handled consistently by delta, batch, bootstrap, stale-outbox replay, and conflict resolution. A local tombstone deletion alone is insufficient because already-paired peers may retain the old tombstone.
- Required regression coverage: delete on device A → sync to B → undo on A → sync/replay/bootstrap to B; assert the restored row survives on both devices, old queued deletes cannot remove it, audit history remains intact, and crash/retry is idempotent.
- This is an open release blocker. Do not claim Undo-after-delete convergence or close the physical two-device acceptance gate until implemented and tested. PR #94 remains Open/Draft and unmerged.

## Undo/tombstone protocol design audit and exact-head CI — 2026-12-22

- Exact documentation head audited: `65a31bb9e1fc29a6616753deec5ddefac093b5ff`. Candidate quality gates passed on this exact SHA: [run 50923737997](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50923737997). Google Chrome browser checks passed on this exact SHA: [run 50923738021](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50923738021). Both PR workflows completed with conclusion `success`.
- Follow-up source inspection confirms the current wire representation carries tombstones as bare prior records (`deletedRecords`) and a bootstrap snapshot as `{ storageKey, record }`; local persistence stores a receipt-time `deletedAt`. Neither representation carries a stable origin mutation version or causal predecessor. Packet `sentAt` is not sufficient: it is packet-level wall-clock metadata, is not bound to each record operation, and does not provide a safe ordering guarantee across devices.
- Therefore, the restoration protocol must not be implemented by merely deleting `peerTombstone:<key>:<id>` on the undoing device, nor by comparing local receipt timestamps. The next implementation must add a per-record operation identity and causality/version metadata to both delete and restore events; persist the winning lifecycle state atomically with canonical records, audit and outbox/inbox markers; and carry that state through STATE_DELTA, STATE_BATCH, bootstrap snapshots, retries and conflict-resolution paths. A restore may supersede only the delete it causally follows; unrelated/concurrent operations must remain conflict-safe.
- The current `filterP2PTombstonedRecords(storageKey, payload)` API has no incoming operation context, so it cannot make a correct version-aware decision. Refactor filtering/application to consume the packet's lifecycle metadata before any conflict merge, and ensure the bootstrap snapshot exports lifecycle state rather than a timeless set of deleted IDs.
- No code change is claimed by this design audit. The Undo/tombstone convergence blocker remains open pending protocol implementation and end-to-end regression. PR #94 remains Open/Draft and unmerged. Do not mark the candidate Production Ready.


## Undo/tombstone receive-path audit — 2026-12-22

- Re-audited the current candidate implementation in `src/data/storage.ts`, `src/data/meshSync.ts`, `src/data/indexedDbVault.ts`, and `src/App.tsx`. The current `peerTombstone:<storageKey>:<recordId>` metadata value stores only the record and a local `deletedAt`; it does not store a stable lifecycle operation ID, origin device, or causal predecessor.
- Outgoing `STATE_DELTA` / `STATE_BATCH` packets still encode deletes as bare `deletedRecords`. The outbox persists the packet for retry, but the packet cannot distinguish an old delete replay from a new delete or a delete that a restore has already superseded.
- Both inbound paths filter the incoming payload through `filterP2PTombstonedRecords` before applying the packet's `deletedRecords`. The filter only checks whether a tombstone key exists. Received deletes are then persisted through `receivedTombstones` in the same durable batch as canonical data and the inbox marker; this is atomic for deletion, but there is no corresponding received-restoration operation.
- Bootstrap exports only the current tombstone snapshot and `attachMeshTombstoneSnapshot` appends those bare records to changes. Conflict resolution likewise carries payload plus bare deleted records and has no causal restore semantics. Thus the gap spans normal delta, batch, bootstrap, outbox replay, and conflict resolution—not only the Undo button.
- Implementation constraint: do not retrofit causality using `deletedAt` or packet `sentAt`; neither is a per-record causal version. The next protocol increment must carry immutable per-record lifecycle events and persist the event set / resolved state atomically with the business commit and outbox or inbox marker. Filtering must resolve the union of known and incoming events before discarding records. Restore must reference the exact delete it observed; concurrent delete/restore remains conservatively deleted or an explicit conflict.
- No production code change is claimed in this audit. The next code change remains gated on a complete packet/schema design and tests for late delivery, duplicate delivery, unknown predecessor, concurrent operations, bootstrap, retry, and crash recovery. Undo/tombstone convergence remains a release blocker; PR #94 remains Open/Draft and unmerged.


## Audited commit role-policy correction — 2026-12-22

- Exact code head: `cc55a2c1d8ed605e2811790ce0c07acd06a5e556`.
- Corrected `commitAuditedStorageBatch` so its ordinary durable-commit branch passes the already-computed `localCommitOptions` into `commitDurableStorageBatch`, matching the backup-restore branch. This ensures the audited wrapper's resolved `queueP2P` policy (including the Supervisor role's default no-broadcast policy) and `fromName` are honored consistently instead of being bypassed by raw caller options.
- Exact-head Candidate quality gates passed: [run 50927523274](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50927523274). Google Chrome browser checks passed: [run 50927523353](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50927523353).
- This is a bounded role-policy correction. It does not implement causal Undo/tombstone supersession. The delete → sync → undo → sync/replay/bootstrap convergence blocker, full lifecycle packet integration, physical two-manager-device acceptance, and authenticated live Supabase backup integration remain open. PR #94 remains Open/Draft and unmerged; do not mark the candidate Production Ready.


## Lifecycle resolver validation hardening — 2026-12-22

- Added cycle detection to `resolveMeshRecordLifecycle`. Unknown predecessor IDs remain valid for out-of-order delivery, but a cycle among operations already present is rejected as an invalid causal history rather than silently producing an empty maxima set.
- Added direct and three-operation indirect cycle regressions in `src/data/meshRecordLifecycle.test.ts`.
- Exact code head: `206a295a8809f634b9df9d3fb87adb599af4bf96`. Candidate quality gates passed on this exact SHA: [run 50930830412](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50930830412). Google Chrome browser checks passed on this exact SHA: [run 50930830587](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50930830587).
- Scope is limited to the pure lifecycle resolver and its unit tests. The resolver is not yet connected to durable tombstone metadata, STATE_DELTA/STATE_BATCH, bootstrap, outbox replay, or conflict resolution. No Undo/tombstone convergence fix is claimed.
- PR #94 remains Open/Draft and unmerged. Continue protocol integration and the independent release gates: exhaustive mutation-handler audit, authenticated live Supabase backup integration, and physical two-manager-device acceptance. Do not mark the candidate Production Ready.


## Causal P2P lifecycle protocol contract — 2026-12-22

- Added `docs/p2p-record-lifecycle-protocol.md` as the implementation contract for immutable per-record delete/restore events, causal supersession, atomic IndexedDB persistence, versioned packet propagation, bootstrap, outbox replay, conflict resolution, and legacy compatibility.
- The contract explicitly rejects timestamp/arrival-order resolution and explains why the existing bare `deletedRecords` format cannot be safely upgraded by inventing receiver-local event IDs.
- Defined ten acceptance cases covering delete/restore convergence, out-of-order delivery, stale replay, subsequent delete, concurrent operations, duplicate delivery, bootstrap, conflict resolution, crash/retry, and physical-device validation.
- This is a design/documentation commit only. It does not connect the lifecycle resolver to durable metadata or P2P packets and does not fix Undo/tombstone convergence. The next code phase must implement the full contract across all receive and send paths, with gated legacy compatibility.
- Protocol contract commit: `9728a08c8f24ee00119f0592b99ab1c1ba5a2dc1`. PR #94 remains Open/Draft and unmerged; physical two-device acceptance and authenticated live Supabase backup integration remain release blockers. Do not mark the candidate Production Ready.


## Pure lifecycle payload filter foundation — 2026-12-22

- Added `applyMeshRecordLifecycleEvents(storageKey, payload, events)` in `src/data/meshSync.ts`. It validates the event set, scopes events to the target storage key, resolves each affected record through the causal resolver, and removes only records whose resolved lifecycle state is deleted. Unrelated storage-key events leave the payload unchanged.
- Added focused regressions for a restore that causally supersedes a delete despite reversed delivery order, a concurrent delete/restore that remains conservatively deleted, and unrelated storage-key events.
- Exact code head: `2b47515d63df5f19dd97d89c7d13af315a394478`. Candidate quality gates passed: [run 50934605046](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50934605046). Chrome browser checks passed: [run 50934605097](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50934605097).
- This is a pure helper and unit-test foundation only. It is not yet called by inbound STATE_DELTA/STATE_BATCH handlers, and lifecycle events are not yet generated by local delete/restore commits, persisted as durable event rows, included in immutable outbox packets, or propagated through bootstrap and conflict resolution. Existing inbound filtering still consults legacy bare tombstone keys before merge. Consequently this change does not fix Undo-after-delete convergence and must not be treated as protocol integration.
- Next implementation must wire the complete event lifecycle atomically across local commits, inbound delta/batch, bootstrap snapshots, immutable outbox replay and conflict resolution. Legacy tombstones without stable operation identity must remain fail-closed; do not infer causal identity from `deletedAt` or `sentAt`. PR #94 remains Open/Draft and unmerged. Physical two-device acceptance and authenticated live Supabase backup integration remain independent release gates. Do not mark the candidate Production Ready.


## Lifecycle packet acknowledgement safety — 2026-12-22

- Exact code head: `216ecce3d5b9b37e399346272a83054528d2e3f9`.
- Inbound `STATE_DELTA` packets with non-empty top-level `lifecycleEvents` and `STATE_BATCH` changes containing lifecycle events are now rejected without ACK. This prevents the receiver from silently discarding causal operations and causing the sender to retire the only durable outbox copy.
- Exact-head Candidate quality gates passed: [run 50936544295](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50936544295). Google Chrome browser checks passed: [run 50936544412](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50936544412).
- This is a fail-closed safety guard, not lifecycle protocol integration. Local delete/restore event generation, atomic event persistence, outbound event snapshots, inbound event merge/application, bootstrap propagation and conflict-resolution ancestry remain unimplemented. Existing legacy tombstone behavior remains in place for packets without lifecycle events.
- PR #94 remains Open/Draft and unmerged. Undo/tombstone convergence, authenticated live Supabase backup integration and physical two-manager-device acceptance remain release blockers. Do not mark the candidate Production Ready.



## Outbound lifecycle event durability and exact-head verification — 2026-12-22

- Exact code head: `147ac9558f851a38d181d73397cbfdf3b015dbe9`.
- Local collection transitions now derive immutable lifecycle events for P2P-eligible record arrays. A record removal creates a delete event; a reappearance creates a restore only when existing causal history proves a prior deletion. Legacy tombstones without event identity are not converted into guessed restore events.
- Lifecycle events are persisted as `meshLifecycle:<eventId>` metadata in the same IndexedDB transaction as canonical records, P2P outbox entries, legacy tombstones and receive markers. The outbound STATE_DELTA and STATE_BATCH envelopes carry the relevant lifecycle event snapshot.
- The write path checks that the lifecycle history has not changed between its pre-transaction read and the IndexedDB transaction. A concurrent lifecycle mutation aborts the commit instead of allowing an event to be based on stale causal ancestry.
- Lifecycle tracking is gated to actual P2P-eligible identity-bearing collections and is not activated for `queueP2P: false` commits. This avoids creating device identity or lifecycle state for unrelated durable writes.
- Exact-head Candidate quality gates passed: [run 50939971543](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50939971543). Google Chrome browser checks passed: [run 50939971934](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50939971934).
- This completes local event generation, durable storage and outbound packet inclusion only. Inbound STATE_DELTA/STATE_BATCH still rejects non-empty lifecycle event sets without ACK; receiver-side merge/application, atomic canonical filtering, legacy tombstone precedence, bootstrap lifecycle snapshots and stale outbox replay remain open. The 5,000-event history ceiling still requires a designed compaction/retention protocol; do not bypass the cap.
- Required next phase: integrate event-set merge and canonical record resolution into both inbound handlers in the same transaction as the inbox marker; then cover duplicate/reordered delivery, conflicting event IDs, concurrent branches, bootstrap, stale replay and injected transaction failure. Physical two-manager-device acceptance and authenticated live Supabase backup integration remain independent release gates.
- PR #94 remains Open/Draft and unmerged. Do not mark the candidate Production Ready.



## Inbound lifecycle receiver audit — 2026-12-22

- The exact-head CI for `f4ea9991e0cafae0d36ad7408957926b744b1d6c` passed both Candidate quality gates (run [50940633163](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50940633163)) and Google Chrome browser checks (run [50940633189](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50940633189)).
- Receiver audit confirms both STATE_DELTA and STATE_BATCH intentionally reject non-empty lifecycle event sets without ACK. This remains the correct fail-closed behavior until causal history and canonical rows can be committed together.
- Existing legacy tombstone filtering currently precedes lifecycle resolution in both receive paths. A restore-aware receiver must reverse this ordering by merging local and incoming event history before deciding whether a canonical record survives.
- Exact legacy tombstone removal is not yet supported by the metadata transaction API: its current deletion primitive is prefix-based. Do not delete `peerTombstone:<key>:<id>` using a prefix that can accidentally match another record ID sharing that prefix.
- `commitDurableStorageBatch` already accepts `receivedOperation` and writes the `peerInbox:<operationId>` marker in the same transaction as canonical records and tombstones. Lifecycle integration must extend this same transaction to event metadata and safe tombstone reconciliation; transport ACK remains strictly after commit.
- No inbound lifecycle implementation was committed in this step. The protocol document now records the actual outbound namespace (`meshLifecycle:<eventId>`), the exact receiver findings, and the remaining transaction/legacy compatibility constraints.
- PR #94 remains Open/Draft/unmerged. Do not claim cross-device delete/restore convergence or Production Ready status.


## Atomic P2P receive follow-up — 2026-12-22

- Candidate head `68937745d2887f8734eb2b31bb1c4a064c52a5b0` passed both exact-head GitHub Actions checks: Candidate quality gates (run [50958897926](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50958897926)) and Google Chrome browser checks (run [50958897908](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50958897908)).
- Inbound `STATE_DELTA` and `STATE_BATCH` paths now merge lifecycle event history, resolve canonical record state, reconcile only exact causally superseded tombstones, and persist canonical data, lifecycle metadata, tombstone changes and the inbox marker in one durable transaction. ACK remains after commit. Lifecycle-bearing record-overlap conflicts fail closed rather than ACKing a conflict snapshot that omits causal history.
- The P2P Playwright harness verifies storage-batch atomicity and that sender ACK waits for its simulated receiver commit. It does **not** execute the actual `App.tsx` receive callback; direct application-handler integration coverage remains an explicit test gap and must not be inferred from the transport harness.
- A PWA smoke-test race was fixed by waiting for IndexedDB inventory hydration before capturing the initial inventory baseline. The Chrome browser workflow now passes on this candidate.
- Remaining release gates: (1) direct `App.tsx` receive-handler E2E for delta and batch, including lifecycle conflict/retry cases; (2) finish independent exhaustive UI mutation-handler audit and add regressions for uncovered paths; (3) design and test lifecycle-event retention/compaction before the 5,000-event validation ceiling is reached; (4) authenticated live Supabase encrypted upload/download, revocation/tamper rejection and clean-browser decrypt/restore; (5) two-manager Android plus optional Supervisor pairing, bootstrap, offline/reconnect, undo/delete convergence and carrier/NAT acceptance; (6) representative real datasets against the 16 MiB operation ceiling.
- These gates are not all software tasks: live Supabase credentials/passphrase and physical Android devices/carrier access are external acceptance dependencies. PR #94 remains Open/Draft and unmerged.


## Lifecycle retention hardening — 2026-12-22

- Added an explicit lifecycle retention planner. Duplicate event delivery consumes no new capacity; a unique event is accepted only when the resulting immutable event history is at or below 5,000.
- Integrated the planner into local and inbound durable commits. An overflow is rejected before the IndexedDB transaction, preserving all prior lifecycle history and preventing a receive ACK.
- No event pruning is attempted. The current peer/outbox model has no durable causal checkpoint acknowledgement frontier, so even old events may still be required by offline peers and delayed outbox replay.
- Added boundary tests for 4,999 → 5,000 acceptance, duplicate delivery, and 5,000 → 5,001 fail-closed rejection.
- Safe distributed compaction remains intentionally disabled. It requires a versioned causal checkpoint, exact checkpoint digest acknowledgements from every authorized paired peer, stale-packet rejection against checkpoint coverage, and explicit revocation/offline-peer semantics. This is a safe retention policy, not a claim that compaction is implemented.


## Business mutation and audit persistence review — 2026-12-22

- Added `docs/business-mutation-audit-review.md` documenting the App-owned business mutation trace, local-first durable commit boundary, inbound P2P/conflict/backup/undo paths, and explicit local-only/destructive exceptions.
- Verified that `commitAuditedStorageBatch` serializes audited mutations, includes the new audit event in the same IndexedDB transaction as canonical records and outbox/inbox metadata, and only updates React audit state after durable success.
- Verified the `persistDomainKey` fallback for shared domain keys delegates to the audited transaction after comparing the durable IndexedDB value, while the auditLogs effect updates only its ref and cannot recursively emit a second audit event.
- Cross-checked the App-owned business setters and their handlers. The apparent setter-only clusters in inventory variance, customs clearance, and warehouse-slip workflows each have an audited multi-key commit immediately before React state publication.
- Inspected workspace components for direct storage writes. Remaining component-level writes are device-local presentation/filter preferences and the optional period-close checklist; no direct canonical business-record write was found in the inspected workspaces.
- Added E2E assertions that successful journal creation persists its audit event and an injected transaction abort leaves the auditLogs row unchanged. The actual App STATE_DELTA receive E2E now verifies that invalid packets do not create audit rows and accepted packets persist the receive audit entry with the inbox/lifecycle/canonical commit. Existing undo E2E continues to verify a durable undo audit event.
- Explicit demo reset remains an intentional destructive exception that clears the demo audit history after draining pending queues. This review does not claim tamper-evident audit storage or eliminate the need for the exact-head browser acceptance run.
