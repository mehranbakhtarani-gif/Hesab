# P2P Record Lifecycle Protocol

Status: design contract; implementation is not yet complete.

This document defines the required wire and persistence semantics for record deletion and restoration. It is intentionally not a claim that Undo-after-delete currently converges across peers.

## Problem statement

The current protocol represents a deletion as a prior row in `deletedRecords` and stores a local key at `peerTombstone:<storageKey>:<recordId>`. The key has no immutable operation identity or causal predecessor. Inbound payload filtering consults the key before merge. Deleting that key locally during Undo cannot retract copies already persisted by other peers, and a delayed outbox packet can reintroduce the old deletion.

Neither packet `sentAt` nor local `deletedAt` can order independent device operations. They are wall-clock timestamps, not causal versions.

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

Persist immutable events in the same IndexedDB transaction as:
- the canonical record collection;
- the audit event for a local user action;
- the P2P outbox envelope for a local mutation, or the inbox idempotency marker for a received operation;
- the lifecycle event rows themselves.

A received duplicate event is a no-op. A crash before transaction commit must leave none of these writes visible; a crash after commit but before transport acknowledgement must be safe to replay. A restore must not be acknowledged before its canonical row and lifecycle event are durable.

Use a namespaced event key such as `peerLifecycle:<storageKey>:<recordId>:<eventId>`. Validate all existing metadata and incoming events inside the same IndexedDB transaction before writes. Do not delete historical lifecycle events as a shortcut. Event compaction requires a separately specified acknowledgement frontier proving every paired peer has advanced beyond the compacted events.

## Wire contract

The next packet schema must carry lifecycle events explicitly:
- `STATE_DELTA`: lifecycle events associated with its one collection change;
- `STATE_BATCH`: lifecycle events associated with each collection change, or a top-level event list with explicit storage-key and record identity;
- bootstrap: a complete lifecycle-event snapshot, not only a set of deleted IDs;
- conflict records and resolution: preserve the same event identities and causal edges;
- immutable outbox replay: resend the exact original event IDs and packet body.

The receiver must validate event shape, supported collection, record identity, unique IDs, event count/size limits, and causal graph before durable mutation. It must merge event sets idempotently and resolve before applying payload filtering. Do not infer event identity from `deletedRecords`, `sentAt`, or receipt time.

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
