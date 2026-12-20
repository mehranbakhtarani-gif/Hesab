# Bank reconciliation: LAN sync rollout gate

## Current boundary

Bank reconciliation sessions are persisted in the browser's IndexedDB `meta` store under the `bankReconciliation:` namespace. They are intentionally device-local. They are included in plain JSON, encrypted JSON, manual snapshots, and rolling automatic snapshots; restore writes the session records and current-session pointer in the same IndexedDB transaction as the canonical accounting records.

They are **not** shared over LAN/P2P or the PostgreSQL shared-sync service yet. Do not describe this feature as multi-device synchronized.

## Why sync is not enabled yet

The client `SharedRecordKey` union and `SHARED_RECORD_KEYS` do not contain a reconciliation record. The SQL `hesab_records_record_key_check` constraint and `hesab_apply_record_batch` RPC allowlist also omit it. Adding only a client-side key would therefore be rejected by the server, and silently treating metadata as shared would bypass the existing version/conflict protocol.

## Required coordinated implementation

1. Define a versioned canonical record, preferably one session per stable `sessionId`, plus an explicit active-session pointer. Store review decisions as append-only events with reviewer, timestamp, decision, selected voucher, and note.
2. Add the record key to the TypeScript union, runtime allowlist, storage mapping, snapshot reconciliation, and remote hydration path.
3. Add a PostgreSQL migration updating both the table constraint and the batch RPC allowlist. Add migration tests for insert, update, conflict, idempotent retry, and inactive-device rejection.
4. Define conflict semantics before rollout: never last-write-wins a confirmed voucher assignment; concurrent confirmations of the same voucher must surface a review conflict.
5. Add Playwright multi-context coverage for two devices, including offline edits, reconnect, duplicate assignment rejection, and replay after browser restart.
6. Run physical acceptance on two Android devices and the configured laptop on the same LAN before calling the workflow production-ready.

## Safety rule

Until all six items pass, keep reconciliation records local to the originating device and rely on the exported backup to move them between devices. The current PWA preview and CI containers do not prove physical multi-device convergence.
