# P2P Lifecycle Checkpoint v2 — Design Decision

Status: schema-v2 local allocation, shadow transport, receiver validation/persistence, and pure merge/resolver primitives are implemented behind compatibility guards; checkpoint protocol and distributed compaction remain disabled.

Date: 2026-12-22

## Decision

Do not compact schema-v1 lifecycle events. Their IDs are opaque UUIDs and their causal edges name those UUIDs directly. A checkpoint that stores only the current maximal event loses the ability to recognize delayed ancestors. A checkpoint that stores every covered UUID does not provide bounded metadata. Neither is a valid compaction.

The next protocol version must introduce a transactionally allocated per-origin sequence number. Sequence allocation must occur in the same IndexedDB transaction as the lifecycle event, canonical record, audit row, and outbox envelope. An aborted business transaction must not consume a sequence number.

## Event schema v2

Keep the immutable UUID event ID for idempotency and add:

- `schemaVersion: 2`
- `originSequence: positive safe integer`
- `originEpoch: stable device-incarnation identifier`

The uniqueness key for ordering is `(originDeviceId, originEpoch, originSequence)`. Sequence numbers are strictly increasing per origin epoch and never reused. Device reinstall/re-enrolment creates a new epoch. The existing `supersedes` relation remains authoritative for cross-origin causality; sequence numbers do not order concurrent events from different origins.

A receiver validates that an origin sequence is not reused by another event ID and that no two events in the same origin epoch claim the same sequence. Gaps are allowed during delivery, but a checkpoint may advance only across a contiguous prefix whose event bodies and causal references have been validated.

## Checkpoint schema

A checkpoint is immutable and content-addressed:

- `schemaVersion: 1`
- `workspaceId` and `rosterEpoch`
- `checkpointId` = SHA-256 of canonical serialized checkpoint content, excluding the ID itself
- `createdByDeviceId`
- per-origin `coveredThroughSequence` contiguous frontiers
- per-record resolved state and maximal causal heads
- causal references for heads, including origin epoch and sequence
- the canonical digest of the covered state

The checkpoint is a causal base, not a last-write-wins snapshot. Its per-origin frontiers summarize compacted event prefixes. Events above a frontier remain ordinary immutable events. A receiver must reject any event at or below an accepted frontier unless it is an exact duplicate proven by the checkpoint's retained identity proof; it must never reinterpret such an event as a new concurrent operation.

## Peer roster and acknowledgement

The roster is the exact set of currently authorized paired device incarnations, persisted durably with a monotonically increasing `rosterEpoch`. A checkpoint proposal names that epoch and the complete sorted roster digest.

Each peer acknowledgement is a durable record keyed by `(checkpointId, peerDeviceId, peerEpoch)` and includes the checkpoint digest and roster epoch. An ACK is emitted only after the receiver has durably validated and stored the exact checkpoint. A transport operation ACK is not a checkpoint ACK.

Compaction is permitted only when every device in the named roster has acknowledged the exact checkpoint ID and digest. A changed roster invalidates an in-flight proposal. A removed device is not silently counted as acknowledged.

## Offline and revoked devices

- Offline but still-authorized device: blocks compaction. Keep the event history and apply backpressure at the existing 5,000-event cap.
- Explicitly revoked device: increment roster epoch and persist revocation before excluding it from a new checkpoint roster. Revocation must be propagated to all remaining authorized peers before a new checkpoint can be accepted.
- Revoked device reconnects: reject incremental packets from its old peer epoch; require fresh authenticated pairing and a full current bootstrap. It cannot submit old outbox packets as current operations.
- Replaced/reinstalled device: treat as a new peer epoch and require full bootstrap; never inherit the old device's ACK.
- Device with unknown or stale roster epoch: fail closed; no checkpoint ACK and no compaction.

## Schema-v1 migration

Schema-v1 UUID events cannot be assigned trustworthy origin sequence numbers independently on each device. Migration therefore requires a coordinated barrier:

1. All currently authorized peers are online and mutually authenticated.
2. Each peer uploads its complete v1 lifecycle history and tombstone state.
3. All peers validate the same merged history and produce the same canonical migration digest.
4. A roster-epoch migration barrier is durably acknowledged by every peer.
5. The coordinator assigns a v2 baseline checkpoint over the merged v1 state. V1 event identities remain represented in the baseline proof; they are not silently rewritten.
6. Only after every peer acknowledges that exact baseline may new v2 sequenced events begin and v1 event bodies be compacted.

If any authorized peer is offline, corrupt, or cannot prove the same baseline, migration and compaction remain disabled. The system continues to enforce the existing 5,000-event fail-closed cap.

## Required implementation order

1. Add durable per-origin sequence allocation to the same transaction used by local lifecycle commits.
2. Add schema-v2 validation, collision detection, merge, and resolver support while retaining v1 compatibility.
3. Add durable roster epochs and explicit revocation transitions.
4. Add checkpoint proposal, receiver validation, durable checkpoint storage, and exact-digest ACK messages.
5. Persist peer checkpoint ACKs and compute eligibility against the checkpoint's immutable roster.
6. Add bootstrap and outbox replay support for checkpoints; reject stale events below accepted frontiers.
7. Add migration barrier and v1 baseline acceptance.
8. Add compaction only after all the above; retain a recovery snapshot and failure-injection coverage.

## Safety invariants

- No event body is deleted before a checkpoint is durably acknowledged by every peer in its immutable authorized roster.
- No checkpoint is accepted based on a transport ACK, a wall-clock timestamp, or a peer's current online status.
- A roster change invalidates pending checkpoint eligibility.
- A crash before transaction commit leaves sequence allocation, event, audit, canonical data, and outbox unchanged.
- A crash after checkpoint persistence but before ACK is safe to retry idempotently.
- Delayed v1 events, delayed v2 events, duplicates, and out-of-order delivery never resurrect a deleted record.
- If proof is incomplete, the implementation retains history and rejects overflow rather than pruning.

## Acceptance matrix

Unit tests must cover sequence allocation rollback, duplicate sequence rejection, cross-origin concurrency, contiguous-frontier gaps, digest tampering, roster changes during proposal, stale peer epochs, revoked-peer replay, delayed v1 events, and exact-checkpoint ACK matching.

Browser integration tests must cover three peers, one offline peer, revocation, re-pairing as a new epoch, crash between durable checkpoint and ACK, outbox replay, and bootstrap from a compacted checkpoint. Physical two-manager-device acceptance remains mandatory before enabling compaction in production.

## Implementation status update

The first schema-v2 validation primitives are now present in `src/data/meshLifecycleCheckpoint.ts`, with focused tests in `src/data/meshLifecycleCheckpoint.test.ts`:

- strict v2 envelope validation and per-origin-epoch sequence collision detection;
- validation that a same-origin causal predecessor has a lower sequence;
- contiguous-prefix frontier validation with a bounded iteration guard;
- a pure next-sequence calculation that rejects invalid/exhausted counters.

The local write path now allocates schema-v2 sequence metadata inside the existing Dexie transaction used for canonical business records, audit-bearing records, schema-v1 lifecycle events, and the P2P outbox:

- `meshLifecycleV2:origin` persists the current device installation epoch.
- `meshLifecycleV2:sequence:<deviceId>:<originEpoch>` stores the per-origin counter.
- `meshLifecycleV2:event:<eventId>` stores the immutable schema-v2 shadow event.
- Allocation reads the counter and existing v2 events from the transaction's metadata snapshot, verifies the counter is not behind the highest durable sequence for that origin epoch, validates the batch, then appends the epoch, counter, and events to the very same metadata write set as the business commit. A transaction abort therefore rolls back both the sequence and its event; concurrent Dexie read-write transactions cannot allocate the same sequence from a stale counter.

Schema-v2 shadow events are now allocated atomically with local business commits and emitted alongside schema-v1 events in outgoing `STATE_DELTA` and `STATE_BATCH` packets. Receivers require an exact v1/v2 shadow match, validate the complete durable history for event-ID and per-origin-sequence collisions, and persist newly received v2 events in the same IndexedDB transaction as the corresponding business mutation and v1 lifecycle history. The existing v1 resolver remains authoritative for live record state to preserve mixed-version compatibility. The pure v2 module now also exposes a record-scoped resolver that validates complete history, resolves causal supersession independent of delivery order, rejects cycles, and conservatively resolves concurrent delete/restore maxima as deleted.

Exact-head CI for the sender-emission branch passed TypeScript validation, 303 unit tests, the production PWA build, three-device WebRTC simulation, actual App P2P receive handlers, lifecycle transaction atomicity, and production Chrome browser checks. The resolver additions are a separate follow-up and require their own exact-head CI before being considered validated.

Checkpoint proposal/ACK messages, durable roster epochs, coordinated revocation, migration barrier, receiver checkpoint storage, and compaction are not implemented. Do not delete lifecycle history or compact schema-v1 events.
