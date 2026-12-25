# Bank reconciliation — approved Supabase live-sync scope

**Decision recorded:** 2026-12-25  
**Implementation base:** `integration/final-main-merge-v2` at `b76db7d3fe16eb7d323b836a9c013fe3d4b2618a`

## Approved scope

Bank-reconciliation sessions and their append-only review events must synchronize through both:
- Direct P2P between paired devices.
- Authenticated Supabase live sync, so a device can recover and converge when its peer is unavailable.

The device-local IndexedDB session remains the source of truth for local work. Importing a statement, reviewing a row, and saving a decision must commit locally first. No network, cloud outage, invalid session, or absent peer may block local reads or writes.

The cloud representation includes the structured reconciliation session baseline and versioned review events needed to reconstruct the review state. It does not upload the original statement file itself. Raw source files remain local unless a separate future decision explicitly changes that boundary.

## Encryption and transport decision

Keep the implementation straightforward; do not introduce a bespoke cryptographic protocol or a second encryption layer for live sync.

- Live Supabase requests use HTTPS/TLS and the existing authenticated device-session mechanism.
- Apply the same server-side authorization, device attribution, validation, version checks, and audit controls as the existing shared sync API.
- Do not add per-record password encryption, custom key exchange, or a new key-management subsystem for live reconciliation sync.
- Continue using the existing client-side AES-GCM/PBKDF2 envelope for encrypted cloud backup. Do not invent a new backup format as part of this scope.
- Never fall back to plaintext backup or the legacy XOR codec for cloud backup.

## Required cloud data contract

Use a dedicated versioned reconciliation record/endpoint rather than forcing session metadata into one of the existing 30 shared business-record keys.

Minimum contract:
- Stable `session_id` and schema version.
- Immutable baseline fingerprint and structured baseline.
- Immutable review events with stable `event_id`, row ID, decision, reviewer, timestamp, optional linked voucher, and explicit superseded event IDs.
- Device ID, server version, updated timestamp, and tombstone/deletion state.
- Idempotent apply operation ID and cursor-based pull/change journal.

Do not use last-writer-wins replacement of an entire session. Duplicate event IDs with identical content are idempotent; reuse with different content is rejected. Different baselines must not auto-merge. Concurrent active decisions for one statement row, or reuse of one voucher across rows, remain visible conflicts requiring explicit resolution. Persist local data and durable publication intent before attempting P2P or cloud transport.

## Acceptance gates

1. Local-only review remains functional with network disabled and no active Supabase session.
2. Authenticated device A uploads a session baseline and review event; device B pulls and durably stores them.
3. Replaying the same operation/event is idempotent; changed content under an existing event ID is rejected.
4. Concurrent decisions remain auditable and produce an explicit conflict; a later resolution names the events it supersedes.
5. Baseline mismatch and duplicate voucher assignment are rejected or surfaced as conflicts, never silently overwritten.
6. Offline outbox survives reload/restart and drains after reconnect.
7. Session and review events are included in the existing encrypted backup/restore round-trip.
8. Cloud outage, expired session, or rejected cloud request never rolls back or blocks a committed local review.
9. Physical-device and heterogeneous-network checks remain consolidated into the final release gate.

## Current implementation boundary

The current Integration code already has local IndexedDB persistence, versioned review events, P2P publication/merge behavior, and inclusion in encrypted backup. The Supabase live shared-record API does not yet replicate reconciliation sessions. This document records the approved scope; it does not claim the cloud implementation or its acceptance tests are complete.
