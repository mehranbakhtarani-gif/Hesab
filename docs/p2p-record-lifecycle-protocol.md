# P2P Record Lifecycle Protocol

Status: outbound and inbound lifecycle integration is implemented; bounded-history compaction and full release acceptance remain incomplete.

This document defines the wire and persistence semantics for record deletion and restoration. The current code derives outbound lifecycle events, validates and merges inbound events, applies causal resolution, and commits inbox/lifecycle/tombstone/canonical state atomically. End-to-end convergence still requires the acceptance matrix and physical-device tests.

## Problem statement

Legacy tombstones still use `peerTombstone:<storageKey>:<recordId>`, but lifecycle-aware operations additionally carry immutable event IDs and causal predecessors. The receiver merges local and incoming lifecycle history before applying collection filtering. Exact tombstone removal is permitted only when a restore causally supersedes the exact delete event associated with that tombstone. Legacy tombstones without event identity remain conservative and are not cleared by an unrelated restore.

Neither packet `sentAt` nor local `deletedAt` orders independent device operations. They are wall-clock timestamps, not causal versions.

## Event model

A lifecycle event is immutable and scoped to exactly one shared record identity:

```ts
type RecordLifecycleEvent = {
  id: string;                 // globally unique: originDeviceId + UUID
  originDeviceId: string;
  storageKey: string;         // must be a supported shared collection
  recordId: string;           // identity field selected by storageKey schema
  kind: 'delete' | 'restore';
  supersedes: string[];       // exact event IDs causally observed by this event
  schemaVersion: 1;
};
```

The event ID is the idempotency key. A restore must name the delete event(s) it observed; it must never supersede an unseen or merely concurrent delete. A new delete supersedes the lifecycle maxima it observed, including a prior restore. Do not use wall-clock time, packet arrival order, or lexical event-ID order to choose a winner.

The existing pure `resolveMeshRecordLifecycle` remains the single ordering primitive. Resolve the union of locally persisted and newly received events for each `(storageKey, recordId)` before deciding whether the canonical row is present. If any maximal event is a delete, resolve conservatively to deleted. A maximal restore with no concurrent delete resolves to present. Cyclic or malformed histories are rejected.

## Persistence contract

The outbound local-write path is implemented: it derives delete/restore events for eligible identity-bearing collections, stores `meshLifecycle:<eventId>` rows in the same IndexedDB transaction as canonical data, P2P outbox and tombstone metadata, and includes the collection event snapshot in STATE_DELTA/STATE_BATCH. The write validator compares the pre-read lifecycle baseline inside the transaction and aborts on concurrent history changes. The 5,000-event validation ceiling is enforced; no compaction is implemented.

The inbound path now accepts validated lifecycle-bearing STATE_DELTA and STATE_BATCH packets. For each packet it reads the lifecycle and tombstone baselines, merges immutable events, rejects malformed/cyclic or conflicting histories, computes exact restore-linked tombstone removals, and applies lifecycle filtering before record merge. It passes `receivedLifecycleEvents`, `receivedOperation`, exact metadata deletes, and a baseline validator into the same durable transaction as canonical records and tombstones. A failed validation or transaction returns false, so the transport does not ACK the packet. Lifecycle-bearing deltas that overlap conflicting local records remain unacknowledged rather than saving a conflict snapshot that would retire the sender's only causal history.



Persist immutable events in the same IndexedDB transaction as:
- the canonical record collection;
- the audit event for a local user action;
- the P2P outbox envelope for a local mutation, or the inbox idempotency marker for a received operation;
- the lifecycle event rows themselves.

A received duplicate event is a no-op. A crash before transaction commit must leave none of these writes visible; a crash after commit but before transport acknowledgement must be safe to replay. A restore must not be acknowledged before its canonical row and lifecycle event are durable.

The current outbound implementation persists events under `meshLifecycle:<eventId>`. Receiver integration must preserve this namespace (or perform an explicit versioned migration); do not silently fork event identity or use the older illustrative `peerLifecycle:<storageKey>:<recordId>:<eventId>` key. Validate all existing metadata and incoming events inside the same IndexedDB transaction before writes. Do not delete historical lifecycle events as a shortcut. Event compaction requires a separately specified acknowledgement frontier proving every paired peer has advanced beyond the compacted events.

## Wire contract

The current packet schema carries lifecycle events explicitly:
- `STATE_DELTA`: lifecycle events associated with its one collection change;
- `STATE_BATCH`: lifecycle events associated with each collection change, or a top-level event list with explicit storage-key and record identity;
- bootstrap: a complete lifecycle-event snapshot, not only a set of deleted IDs;
- conflict records and resolution: preserve the same event identities and causal edges;
- immutable outbox replay: resend the exact original event IDs and packet body.

The receiver must validate event shape, supported collection, record identity, unique IDs, event count/size limits, and causal graph before durable mutation. It must merge event sets idempotently and resolve before applying payload filtering. Do not infer event identity from `deletedRecords`, `sentAt`, or receipt time.

## Receiver integration status and remaining constraints

- STATE_DELTA validates and merges local plus incoming events before filtering the incoming payload. It computes causally justified exact tombstone removals and supplies the metadata baseline guard to the durable commit.
- STATE_BATCH validates all collection changes and lifecycle events as one unit. It derives merged lifecycle state and exact tombstone removals before committing; the batch is not partially applied when validation or persistence fails.
- `commitDurableStorageBatch` persists `receivedOperation` as `peerInbox:<operationId>` atomically with canonical records, received lifecycle events, tombstones, and exact metadata deletes. The transport ACK remains downstream of the receive callback's successful durable result.
- Lifecycle metadata is bounded by the 5,000-event validation ceiling, but no safe compaction/retention protocol exists yet. Do not delete old events to work around the ceiling: compaction needs a causal acknowledgement frontier across every paired peer, including peers that are offline.
- Lifecycle-bearing conflicts with local overlapping record changes fail closed without ACK. A future conflict workflow must preserve the causal event graph and inbox/outbox replay guarantees before it can safely acknowledge such packets.
- Legacy tombstones without `lifecycleEventId` cannot be causally mapped to an immutable delete event. They remain fail-closed and are not removed merely because a restore event exists.

## Checkpoint v2 design decision

The implementation must follow [P2P Lifecycle Checkpoint v2](./p2p-lifecycle-checkpoint-v2.md). Schema-v1 UUID events cannot be safely compacted into a bounded causal frontier because they have no origin sequence. The v2 design requires transactionally allocated per-origin sequence numbers, an immutable roster epoch, durable exact-digest acknowledgements, a coordinated v1 migration barrier, and stale-peer rejection. This is a design specification only: no checkpoint message, acknowledgement store, migration barrier, or distributed compaction is enabled by this document. The existing 5,000-event fail-closed policy remains authoritative until implementation and acceptance tests are complete.

## Retention and compaction policy

The current release uses a strict, fail-closed retention policy at 5,000 unique lifecycle events:

- Duplicate delivery is idempotent and consumes no additional capacity.
- A new unique event is accepted only when the merged history remains at or below 5,000 events.
- No existing event is pruned. If an inbound or local commit would exceed the cap, the entire commit is rejected before the IndexedDB transaction and no ACK is emitted.
- This is intentional. The current paired-peer and outbox schemas do not persist a causal checkpoint acknowledgement frontier. A transport ACK for one packet is not proof that a peer durably incorporated every ancestor needed to resolve later replays.
- Revoked peers are not silently treated as having acknowledged history. A future protocol must explicitly define how revocation, pending revocation sync, device replacement, and long-offline peers affect checkpoint eligibility.

A safe compaction protocol is not implemented. It must introduce a versioned per-record (or per-origin vector) checkpoint that preserves the complete causal coverage of compacted event IDs, persist that checkpoint atomically, distribute it through bootstrap and outbox replay, and collect durable checkpoint acknowledgements from every currently authorized peer. The receiver must reject stale packets whose causal ancestry is not covered by the accepted checkpoint. Compaction is allowed only after all required peers have acknowledged the exact checkpoint digest; until then, history remains intact. A checkpoint cannot merely retain the current maximal event if its transitive ancestry is discarded: delayed ancestors would otherwise become falsely concurrent.

The policy helper and tests are in `src/data/meshRecordLifecycleRetention.ts` and `src/data/meshRecordLifecycleRetention.test.ts`. They prove duplicate accounting, the 5,000-event boundary, and fail-closed behavior at 5,001. These tests do not claim that distributed checkpoint compaction exists.

## Legacy compatibility

The existing bare-record tombstone format has no safe causal identity. It cannot be converted into a trustworthy event by assigning a fresh ID at each receiving device, because peers would then disagree about whether two deliveries are the same delete.

Until an explicit migration policy is implemented, mixed old/new peers must fail closed for ambiguous legacy deletion/restoration interactions. Do not silently interpret an old bare tombstone as superseded by a new restore. A migration may use a deterministic legacy identity only if it can prove stable origin and operation identity across all senders; the current packet does not provide enough information to do so.

## Required acceptance matrix

1. Delete on A, receive on B, restore on A, receive restore on B: row is present on both.
2. Restore reaches B before its superseded delete: row remains present after the delayed delete arrives.
3. An older immutable delete outbox replay after restore: no resurrection of deletion.
4. A new delete that observes the restore: row is deleted.
5. Concurrent delete and restore from separate devices: conservative deleted/conflict result; never arrival-order dependent.
6. Duplicate delivery of either event: idempotent and no duplicate audit event.
7. Bootstrap after arbitrary event delivery order: same resolved state on all peers.
8. Conflict resolution preserves event ancestry and cannot erase a concurrent delete.
9. Failure injection before and after the IndexedDB commit: no partial canonical/event/outbox/inbox state; replay after commit is safe.
10. Three-device simulation plus physical two-manager-device acceptance.

## Rollout gates

Implementation is incomplete until all delta, batch, bootstrap, outbox replay, and conflict-resolution paths use this model; legacy compatibility is explicit; unit, failure-injection, browser E2E, and multi-peer tests pass. A successful pure resolver test suite alone is not protocol acceptance. Physical device acceptance and authenticated live Supabase backup integration remain independent release gates. PR #94 must remain Draft until all required gates pass.
