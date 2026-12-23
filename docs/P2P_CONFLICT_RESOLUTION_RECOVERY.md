# P2P Conflict Resolution: Crash-Recovery Contract

## Current boundary

The P2P operation journal (`hesab-peer-operation-journal-v1`) and the canonical business database (`hesab-local-first-v1`) are separate IndexedDB databases. IndexedDB does not provide a transaction spanning both databases. A conflict resolution must therefore be implemented as an idempotent recovery protocol, not described as one cross-database atomic transaction.

The current conflict journal APIs persist an intent (`resolving`) and later a completion (`resolved`). They do not themselves commit the chosen business payload, create a P2P replication operation, or recover an interrupted resolution. Do not enable a UI action that treats these primitives alone as a completed resolution.

## Required protocol

1. **Validate and pin intent.** Load the durable conflict, validate its storage key and chosen payload against the domain schema, and persist the selected choice. A repeated request with the same choice must resume; a different choice must fail closed.
2. **Commit canonical business state.** In one transaction in `hesab-local-first-v1`, persist the chosen record, the normal Supabase/local sync outbox effects where applicable, and a resolution marker containing conflict ID, choice, payload fingerprint, and deterministic P2P operation ID. The marker is the evidence that the business commit completed.
3. **Enqueue P2P publication idempotently.** For a local choice, create a STATE_DELTA operation using the deterministic operation ID. The P2P journal's existing enqueue API rejects reuse of that ID with a different immutable packet. Delivery ACK remains per peer and is not the same as conflict resolution.
4. **Finalize the conflict journal.** Only after the canonical marker exists and the P2P enqueue step has completed (or has been durably determined unnecessary because there are no paired peers) may the conflict journal transition to resolved.
5. **Recover on startup.** Scan canonical resolution markers. If the matching journal row is still resolving, retry the same deterministic P2P enqueue and finish. Never generate a new operation ID during recovery. If the marker is absent, revalidate the canonical baseline before retrying the chosen commit; if the baseline changed, preserve the conflict for manual review.
6. **Retain audit evidence.** Keep the resolution marker or a compact completion record long enough to make retries and support diagnostics safe. Do not equate transport ACK with user conflict resolution.

## Safety invariants

- Local reads and writes remain available offline; this workflow must not require Supabase or a live peer.
- A failed canonical commit must not change React state or show success.
- A crash after canonical commit but before P2P enqueue must be recoverable without duplicate logical operations.
- A crash after P2P enqueue but before conflict finalization must be recoverable by re-enqueuing the identical operation ID and packet.
- Remote-choice application must validate the payload and compare the current canonical revision/baseline before replacing it.
- Choosing the local version must create a new outgoing operation; the received operation's ACK only confirms durable receipt.
- Until the orchestration and IndexedDB restart tests exist, conflict resolution controls must remain disabled and unresolved conflicts must remain visible.

## Incremental implementation status

- [x] Deterministic P2P conflict-resolution operation ID helper.
- [x] Delivery queue accepts a caller-supplied stable operation ID; the journal's existing immutable identity check makes repeated enqueue safe.
- [x] Unit test for deterministic ID generation and invalid empty IDs.
- [ ] Canonical IndexedDB resolution marker committed atomically with the selected business record.
- [ ] Startup scanner and replay of incomplete resolution markers.
- [ ] Domain-specific schema and baseline/revision validation for all supported record keys.
- [ ] UI wiring to the canonical conflict journal.
- [ ] Real IndexedDB persistence, crash/restart, and multi-device acceptance tests.
