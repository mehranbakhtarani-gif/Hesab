# Bank reconciliation peer-review synchronization gap

Baseline: `fe7345ff47107fc0240d3855ea188851b780d9bf` (after invoice lifecycle P2P merge).

## Verified current behavior

- `BankReconciliationModal` loads and saves review sessions through `bankReconciliationStore.ts`.
- `saveBankReconciliationSession` writes the session and last-session pointer atomically into the Dexie `meta` store using `persistLocalMetaEntriesAtomically`.
- Review decisions are retained as validated append-only `reviewEvents` with event IDs, reviewer, timestamp, status, linked voucher and optional note.
- The store exports a versioned `BankReconciliationBackupPayload` and prepares validated prefix replacement for restore.
- JSON and encrypted JSON backup, rolling local snapshots, and restore paths explicitly include `bankReconciliation`.
- The modal itself states that reports and decisions are device-local and not synchronized to other devices.
- The business bank transaction records (`bankTxs`) already have their own P2P publication paths. That does not synchronize this separate review-session metadata.

## Missing behavior

Review sessions and their audit events live in IndexedDB metadata, not in the shared-record model or the durable P2P operation journal. A decision confirmed on one device therefore does not automatically appear on another paired device. Existing backup/restore is a manual transfer path, not live peer synchronization.

## Required design constraints

1. Preserve local-first behavior: import and review must commit locally before any peer send; absence of peers or network must never block the local review.
2. Use immutable, versioned review events with stable IDs. Do not rely only on last-writer-wins full-session replacement.
3. Persist publication intent durably before transport; keep it through offline periods, reloads, send failures and lost ACKs.
4. Receiver must validate session ID, statement row ID, event ID, status, reviewer metadata and linked voucher reference before durable commit and ACK.
5. Deduplicate by event ID. Concurrent decisions for the same statement row must be surfaced as a review conflict; never silently overwrite one reviewer's decision.
6. Keep raw imported statements and reviewer notes private to paired devices unless an explicit cloud-sharing policy is approved.
7. Keep JSON backup compatibility and the current atomic local restore path.

## Acceptance tests

- Two-browser P2P: import session on device A, receive durable session baseline on B.
- Two-browser P2P: confirm/reject decision on A; B durably stores event before ACK.
- Duplicate event delivery: ACK without appending a second audit event.
- Offline peer: local decision succeeds, durable outbox survives reload, reconnect catches up.
- Lost ACK: receiver reloads after durable commit, re-ACKs duplicate without double apply.
- Concurrent decisions for same row: both events remain auditable and a deterministic conflict is raised for explicit resolution.
- Backup round-trip: all sessions, pointers and review events survive JSON/encrypted backup restore.
- No paired peer: local workflow remains fully functional.

Do not mark this area complete until the two-browser delivery, conflict and reload cases pass.
