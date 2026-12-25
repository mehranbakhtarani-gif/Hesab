# Phase 4 — P2P and Supabase live-sync acceptance

**Working branch:** `feat/phase4-live-sync-acceptance`  
**Base Integration SHA:** `8a36e67021152b7eab4fe891e598762f63b22d93`  
**Implementation checkpoint:** `471f44e6cc8fc1a6d60c2f86748766883949b057`  
**Status:** implementation and automated protocol coverage exist; authenticated live-device acceptance remains open.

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

These tests do not impersonate a live Supabase session and are not evidence of production network acceptance. Exact-head CI is required before this test change is considered validated.

## Remaining phase-4 acceptance

1. Use authenticated sessions on the enrolled devices to run login, initial snapshot, pull, apply, and a second pull that proves the remote version and cursor converge.
2. Verify a transient network failure retries the same durable operation ID and byte-equivalent logical batch without duplicate records.
3. Verify 409 conflict handling captures both local and remote versions, resolves explicitly, and does not replay the rejected immutable batch.
4. Verify expired/revoked sessions stop cloud requests without blocking local reads, writes, startup, or P2P.
5. Verify the three-device P2P mesh on real devices and heterogeneous networks at release time, including restart/retry and carrier NAT.
6. Decide whether bank-reconciliation sessions must be part of Supabase live shared-record sync; they currently use their dedicated P2P/meta-store path and encrypted backup.

## Physical-test policy

Per the user's release decision, physical-device acceptance for **all phases** is consolidated into the final release gate. It will be executed at publication time, not used to block continued implementation work. This deferral does not count physical tests as passed and does not remove them from the release checklist.

## Release evidence still required

- Authenticated live Supabase login/snapshot/pull/apply round-trip.
- Retry/idempotency and conflict-resolution evidence from live sessions.
- P2P three-device physical acceptance under real network/NAT conditions.
- Offline local reads/writes remain successful when Supabase is unavailable or the session is invalid.
