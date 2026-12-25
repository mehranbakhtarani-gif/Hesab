# Phase 4 — live acceptance results (2026-12-25)

The bank cloud implementation is merged and deployed. Migration `hesab_bank_reconciliation_cloud_sync` is applied to Supabase project `uqoswufsvvpgmlsktwpp`; `hesab-shared-api` is active at version 13.

**Live acceptance passed twice:**
- [Run 51742564119](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51742564119)
- [Run 51742573583](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51742573583)

Verified in both runs:
- Authenticated apply and second-device cursor pull of the baseline and review event.
- Same-operation retry after discarding the first successful response; server returned the stored idempotent receipt.
- Same event ID/payload deduplicated; changed payload and changed immutable baseline rejected with HTTP 409.
- Concurrent review decisions preserved as append-only events and later explicit resolution retained.
- Revoked device session rejected.
- AES-GCM/PBKDF2 encrypted cloud backup upload, manifest list, download/read-back and exact decryption.
- Wrong passphrase and tampered envelope/checksum rejected.
- Temporary encrypted backup deleted and synthetic bank session removed.

Post-run database verification returned zero rows for the synthetic session, review events, change journal and operation receipts; zero active cloud-backup manifests and zero storage objects remained.

The workflow replaced the active sessions for `mehran_mobile` and `shop_laptop` and logged out the test sessions. Both devices must sign in again to restore shared sync.

Still open before Phase 4 can close:
1. Exercise a real transient network outage during an in-flight live request and verify outbox retry after reconnect. The unit test covers commit-then-lost-response; the live workflow emulates an unknown outcome by discarding the first response and retrying the same operation ID.
2. Exercise an expired session while an operation is in progress. The live workflow verified rejection after revocation, not expiry during a pending operation.
3. Complete physical three-device P2P, heterogeneous network/NAT and full offline restart acceptance. Automated three-browser WebRTC mesh is not a substitute for physical-device testing.
4. Verify the deployed PWA offline/reload/restart path after PR #257 syncs the latest Integration snapshot.

Do not label Phase 4 100% complete until these remaining gates have evidence.

---

# Phase 4 — live deployment checkpoint (2026-12-25)

PR #258 is merged into Integration at `c2d6683428a8e84fb37bb18c34c60ee3002697d8`. Its exact head `aba731eb8224919fe1b243deb0fbc4b28c5757e5` passed TypeScript validation, unit tests, production build, PostgreSQL migration tests and both Playwright browser shards.

The bank-reconciliation migration `20261225100000_hesab_bank_reconciliation_cloud_sync` has been applied to Supabase project `uqoswufsvvpgmlsktwpp`. The `hesab-shared-api` Edge Function is active at version 13 with authenticated bank apply/pull and restricted synthetic-session cleanup.

The merged client path includes:
- Atomic durable IndexedDB cloud outbox entries alongside local session and P2P publication intent.
- P2P-originated and backup-restored sessions also enter the cloud outbox.
- Cursor-based cloud pull merges immutable review events atomically; cloud-originated changes do not echo back to the outbox.
- Stable operation IDs and idempotent retry, immutable baseline enforcement, event-ID reuse rejection, explicit 409 conflicts, and preservation of concurrent decisions.
- Original bank statement files and filenames remain local during live bank sync.
- Existing encrypted backup remains AES-GCM/PBKDF2; no custom crypto was added.

Still required before Phase 4 can close:
1. Merge and run the gated synthetic live acceptance workflow on two enrolled devices. It verifies baseline apply, second-device pull, same-operation retry after discarding the first response, same-event dedupe, changed event and baseline rejection, concurrent review events and explicit resolution, revoked-session rejection, encrypted backup upload/list/download/read-back, correct decryption, wrong-passphrase/tamper rejection and cleanup of synthetic records.
2. Verify the test leaves no synthetic bank session or cloud backup manifest/object behind. Both selected device sessions are replaced by the controlled login and logged out at the end; the two devices must sign in again afterward.
3. Verify backup restore interrupted-startup behavior in the browser app; the IndexedDB restore journal and unit coverage exist, but this live acceptance script only verifies the encrypted cloud round-trip.
4. Keep physical three-device P2P, heterogeneous network/NAT and full offline restart acceptance as final release gates. These are not counted as passed.

Do not claim Phase 4 complete until the live workflow passes and release-gate physical tests have evidence.

---

# Phase 4 — implementation checkpoint (2026-12-25, branch `feat/phase4-bank-reconciliation-cloud-sync`)

A dedicated bank-reconciliation cloud path has now been implemented in this branch; it is **not yet production-accepted**.

Implemented in this branch:
- Dedicated Supabase tables for immutable session baselines, append-only review events, operation receipts and a cursor journal. RLS is enabled and direct client-role access is revoked; the Edge Function calls the RPC only after validating the existing device session.
- Atomic PostgreSQL apply RPC with stable operation receipts, immutable baseline enforcement, duplicate event idempotency, changed-payload rejection, explicit baseline/event conflicts and journal writes.
- Authenticated Edge Function actions `bank_reconciliation_apply` and `bank_reconciliation_pull`, using the existing HTTPS/TLS and HMAC-backed device session.
- Browser API methods for apply and cursor pull.
- A durable IndexedDB cloud outbox is written in the same metadata transaction as the local reconciliation session and existing P2P publication intent. Transport failure leaves the local session and cloud operation queued; retries reuse the stored operation ID and payload.
- Cloud pull merges append-only review events through the existing event-aware local merge routine; it does not replace a whole session with last-writer-wins.
- The raw bank statement filename and original file are not sent to Supabase. Only structured baseline and review events are included.
- UI triggers background cloud drain/pull on save, modal open and network reconnect; local save does not wait for cloud availability.
- Added client and cloud-payload unit tests plus PostgreSQL migration assertions for RLS, RPC presence, idempotency and immutability.

Branch implementation commits are on `feat/phase4-bank-reconciliation-cloud-sync`; exact-head CI is the next gate. The migration and Edge Function have not yet been applied/deployed to the live Supabase project.

Still required before Phase 4 can close:
1. Exact-head TypeScript/unit/build/browser CI and local PostgreSQL migration test must pass; fix any failures on this branch.
2. Merge the reviewed implementation into Integration, apply the migration to the connected Supabase project, and deploy the updated Edge Function.
3. Run a controlled authenticated two-device bank-session acceptance: baseline apply, second-device cursor pull, event merge, same-operation retry, same-event retry, changed-event rejection, baseline mismatch and explicit concurrent-decision conflict. Use only a synthetic non-financial test session and verify cleanup; do not touch real bank statements or accounting records.
4. Exercise transient network loss and session expiry/revocation against the live bank sync endpoints. Local writes must remain available and pending outbox entries must survive reload/restart.
5. Verify the existing encrypted AES-GCM/PBKDF2 backup includes the bank sessions and review history and complete live upload/list/download/read-back/restore, wrong-passphrase/tamper rejection and interrupted restore.
6. Keep physical three-device P2P, heterogeneous network/NAT and full offline restart acceptance as final release gates, as previously requested. Deferred physical tests are not counted as passed.

Do not claim Phase 4 complete until these gates have evidence. PR #15 remains Draft and Main remains unchanged.

---

# Phase 4 — P2P and Supabase live-sync acceptance

**Working branch:** `feat/phase4-live-sync-acceptance`  
**Base Integration SHA:** `8a36e67021152b7eab4fe891e598762f63b22d93`  
**Implementation checkpoint:** `471f44e6cc8fc1a6d60c2f86748766883949b057`  
**Status:** authenticated two-device Supabase API acceptance PASSED on 2026-12-25; automated protocol coverage and database-level apply verification exist; remaining gates are live transient-network/conflict/session-invalid scenarios, bank-reconciliation cloud scope, and final physical-device acceptance.

## Live Supabase project audit — 2026-12-25

Read-only inspection of project `Hesab-Shared` (`uqoswufsvvpgmlsktwpp`, region `eu-central-1`) found:

- Project status is `ACTIVE_HEALTHY`; Edge Function `hesab-shared-api` is ACTIVE at version 12. The function's platform `verify_jwt` setting is false; the handler performs its own HMAC session verification and database-backed revocation/expiry lookup. Requests must therefore continue to carry the app's custom bearer session, not just the publishable API key.
- Supabase security/performance/health issue checks completed with no warning-or-higher findings.
- The database contains 30 shared record rows, 42 retained change-event rows (latest event ID 44), four operation receipts, three device rows, and three sync cursor rows. The event and receipt history currently attributes activity only to `mehran_mobile`.
- All three stored device cursors currently equal 44. `mehran_mobile` and `shop_laptop` have valid sessions and were last seen on 2026-12-25; `ehsan_mobile` also has a currently valid session, but its last-seen timestamp remains 2026-12-20.
- The two recent devices have cursor updates at 2026-12-25 03:32:52 UTC and 03:33:51 UTC. This is evidence that recent authenticated sync traffic reached the function and updated cursors, but not proof that `apply` completed.
- The read-only audit initially found the latest retained business event and all four operation receipts dated 2026-12-20. After explicit user approval, a single synthetic non-financial marker was applied to `auditLogs` through `hesab_apply_record_batch` (event 45), then the exact prior payload was restored (event 46). Post-cleanup verification confirmed the original four entries remain and the marker is absent. This proves the database RPC and event-journal path, but not the authenticated Edge Function or second-device pull path.
- This audit was read-only; no credentials, session rows, business records or cursors were changed.

This database snapshot is useful operational evidence, but it does **not** prove that three devices have recently completed live sync. The stale `ehsan_mobile` last-seen timestamp and single-device event/receipt history must be resolved by a real authenticated session test before Phase 4 can close.

## Verified implementation already present on the Integration base

- Supabase shared API client supports authenticated setup/login/logout, atomic snapshot, cursor-based pull and version-checked apply.
- The sync engine performs initial snapshot reconciliation before publishing local-only records; subsequent cycles pull remote events before pushing durable local outbox rows.
- A prepared outbox batch retains its operation ID and logical payload across retries. A version conflict is captured as a durable local conflict rather than blindly replayed.
- Snapshot bootstrap and retention-reset recovery use the atomic records-plus-event-cursor RPC.
- Direct P2P has a three-browser-context WebRTC mesh acceptance test covering full-mesh connectivity, receiver persistence before ACK, per-peer queue drain and duplicate suppression.
- P2P conflict resolution and restart/retry paths have automated unit/E2E coverage.

## New phase-4 client contract coverage

The new tests in `src/data/sharedSync.test.ts` exercise the authenticated browser-client boundary with a mocked HTTP transport:

1. Snapshot sends the bearer session and maps records plus the atomic event cursor.
2. Pull sends the caller's cursor and maps retention-reset snapshot metadata.
3. Apply preserves a caller-supplied stable operation ID across retry semantics and rejects an out-of-contract record key before network I/O.
4. HTTP 409 errors preserve status, server error code and structured conflict details.

These tests do not impersonate a live Supabase session and are not evidence of production network acceptance. Exact-head CI is required before this test change is considered validated. The post-merge Integration SHA `ca00bdd9e5c86c0c7c4050e87f88783fc0a2f155` passed validation, both Playwright shards, PostgreSQL migration tests and dependency audit.

## Remaining phase-4 acceptance

1. Exercise transient network loss during an authenticated apply and prove retry reuses the same durable operation ID and logical payload without duplicate records.
2. Exercise a live 409 conflict and verify both versions are captured, resolution is explicit, and the rejected immutable batch is not replayed.
3. Verify expired/revoked sessions stop cloud requests without blocking local reads, writes, startup, or P2P.
4. Verify the three-device P2P mesh on real devices and heterogeneous networks at release time, including restart/retry and carrier NAT.
5. Implement and live-accept the approved bank-reconciliation Supabase sync contract. Scope is now approved and recorded in `docs/roadmap/BANK_RECONCILIATION_SUPABASE_SCOPE.md` (PR #255, merged as `b6cdb92da4a2186642215753c66f710f5f308551`). Bank sessions and append-only review events must sync over P2P and authenticated Supabase; local IndexedDB remains authoritative for offline work. Live sync uses HTTPS/TLS and the existing device-session authentication; encrypted backups retain the existing AES-GCM/PBKDF2 format. No bespoke encryption layer is approved.

## Physical-test policy

Per the user's release decision, physical-device acceptance for **all phases** is consolidated into the final release gate. It will be executed at publication time, not used to block continued implementation work. This deferral does not count physical tests as passed and does not remove them from the release checklist.

## Release evidence still required

- Authenticated live Supabase login/snapshot/pull/apply round-trip.
- Retry/idempotency and conflict-resolution evidence from live sessions.
- P2P three-device physical acceptance under real network/NAT conditions.
- Offline local reads/writes remain successful when Supabase is unavailable or the session is invalid.


## Authenticated two-device live acceptance harness

A Node 22 script now exercises the deployed Edge Function through its real authenticated `login`, `snapshot`, `apply`, `pull` and `logout` routes. Its syntax is checked automatically by `npm test` and the standard Integration CI.

- Script: `scripts/phase4-live-sync-smoke.mjs`
- Required repository secret: `HESAB_PHASE4_WORKSPACE_PASSWORD`
- Select two distinct enrolled device IDs using the `HESAB_PHASE4_DEVICE_A` and `HESAB_PHASE4_DEVICE_B` environment variables.
- The script refuses to run unless `HESAB_PHASE4_CONFIRM_SESSION_REPLACEMENT=yes`.
- It compares both starting snapshots, applies one unique non-financial marker to `auditLogs`, retries the exact same operation ID/payload, verifies the second device pulls the marker once, restores the exact original payload, and verifies both snapshots converge.
- Cleanup is guarded by the expected version. If another writer changes `auditLogs` during the probe, the script refuses to overwrite that concurrent change and reports that cleanup needs review.
- **Session impact:** the server replaces the active session for each selected device slot at login. The workflow therefore requires explicit confirmation and both selected devices must sign in again after the run. Do not dispatch it until both devices can be re-authenticated.
- Run the script manually from a trusted Node 22 environment only after coordinating the session replacement and re-login. Ordinary CI only syntax-checks the harness; it never changes production data.

This harness provides an authenticated API-level round-trip gate. It does not replace the final browser-client and physical-device acceptance, including offline behavior and carrier NAT.


## Live authenticated two-device acceptance — PASS (2026-12-25)

- Workflow: [run 51735624484](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51735624484); tested Integration base SHA: `01eeae244e67b692631a5fed53a686f6ea8a006a`.
- Tested head SHA: `44566e11f6665cfce86da9f500d554fe98822c83`; all five required checks completed successfully: authenticated two-device round-trip, both browser E2E shards, PostgreSQL migration, and validate.
- Live log assertions: authenticated apply and same-operation retry preserved the original result; the second authenticated device pulled and observed the synthetic marker; the exact pre-test `auditLogs` payload was restored; both device snapshots converged.
- Database post-run audit: no open sync conflicts; device cursors reported `mehran_mobile=46`, `shop_laptop=48`, and `ehsan_mobile=44`. Both tested device sessions were logged out by the harness cleanup and must sign in again before further use.
- The harness restored the original audit payload. No synthetic marker remains. This is API-level live acceptance, not physical-device acceptance.
- The workflow-only PR #253 was merged into Integration as `001aef6c88339fafcda3b94c9e5fb39eb9f6c6e1` after all five checks passed on its exact head SHA.


## Follow-up acceptance coverage — 2026-12-25

The approved bank-reconciliation scope is no longer an open product decision. PR #255 merged the scope document into Integration. This is a decision record only; the dedicated Supabase schema/API, durable local cloud outbox, immutable review-event replication, conflict handling and live two-device bank-session acceptance are still implementation gates.

Additional client-boundary tests were added on branch `test/phase4-fault-recovery-acceptance`:
- A simulated server commit followed by a lost HTTP response, then replay of the exact same operation ID and payload. The receipt model proves one server-side commit and an idempotent retry result.
- An explicit HTTP 409 apply conflict preserving expected/actual versions and proving the rejected immutable batch is not silently retried by the API client.

These are deterministic fault-injection tests, not live production network/conflict acceptance. Existing automated tests cover missing and expired/revoked sessions and fail-closed behavior. Live production transient-network, conflict and session-revocation scenarios remain separate acceptance gates.

## Current phase-4 closure status

**Implementation status: not yet complete.** The authenticated two-device shared-record API round-trip and automated P2P mesh coverage are verified. The remaining work is:
1. Implement and test the approved bank-reconciliation Supabase sync path.
2. Execute controlled live transient-network retry, 409 conflict and expired/revoked-session scenarios without losing local data.
3. Verify encrypted cloud-backup restore as its own backup/recovery acceptance gate (do not confuse backup implementation with a successful restore test).
4. Preserve physical three-device P2P, heterogeneous network/NAT and full offline restart acceptance as final release gates, as previously requested.

The physical-device gates are intentionally deferred to release and are not counted as passed. PR #15 remains Draft until the implementation and required acceptance evidence are complete.
