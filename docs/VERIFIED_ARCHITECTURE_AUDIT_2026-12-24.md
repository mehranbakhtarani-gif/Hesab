# Verified architecture audit — 2026-12-24

Audit baseline: integration branch commit `bea4304776403aab1fbccafa5d8e0b86267b116a` (PR #140 merged).

This document records repository evidence, not a production-readiness declaration.

## Verified working paths

- Canonical shared business writes pass through `commitDurableStorageBatch` and `persistLocalRecords`. Dexie database `hesab-local-first-v1` commits the record rows and eligible Supabase outbox rows in one transaction. The legacy localStorage copy is updated afterward; failed mirror writes retain repair metadata.
- Backup restore has a durable local-settings journal. Startup replays interrupted restore work before enabling persistence and blocks divergent storage copies rather than choosing a winner.
- P2P has a separate IndexedDB operation journal (`hesab-peer-operation-journal-v1`) with per-peer Outbox acknowledgements, retry/backoff, Inbox deduplication and durable conflict records.
- Two-browser Playwright coverage now includes offline catch-up, duplicate delivery, lost-ACK recovery, Outbox/Inbox reload durability, conflict-resolution delivery/recovery and transient WebRTC send failure. PR #140 added the transient send-failure case; exact PR-head Playwright run passed 61 tests.
- PWA Preview deployed commit `bea4304776403aab1fbccafa5d8e0b86267b116a`. Deployed PWA acceptance run `51464197753` passed 14/14, including offline entry and true offline reload.

## Remaining architecture gaps (do not mark complete)

### 1. IndexedDB-primary reads

`loadStored` still initializes React synchronously from localStorage. Startup recovery compares the legacy vault, canonical local-first records and localStorage; it hydrates missing values and quarantines divergent copies. This is a safe migration bridge, but it is not yet a pure IndexedDB-primary initial read/hydration path.

### 2. P2P outbox is not transactionally coupled to every business commit

The canonical business transaction and P2P operation journal are separate IndexedDB databases. `commitDurableStorageBatch` commits business rows and the Supabase outbox, while App call sites invoke `recordOfflineMutationAndBroadcast` / `broadcastDeltaSilently` afterward; those helpers enqueue P2P work asynchronously. The peer journal itself explicitly documents that not all business mutations are routed through it.

Consequences:
- A crash between the canonical business commit and the subsequent P2P enqueue can leave a locally committed mutation without a corresponding P2P operation.
- The full call-site inventory must prove every shared business mutation is covered, including multi-record accounting operations.
- A future implementation should use a recoverable intent/reconciliation protocol or a shared transaction boundary. Do not claim cross-database atomicity.

The existing two-device tests prove the tested delivery/retry/reload paths, not this business-commit-to-P2P-enqueue crash boundary.

### 3. Supabase encrypted backup/restore is not implemented

The current Edge Function actions are setup, login, logout, snapshot, pull and apply. The client exposes shared-record replication and local JSON backup/restore, but the inspected code has no Supabase Storage encrypted backup upload, manifest/read-back verification, backup listing or transactional cloud restore flow.

Keep Supabase live sync and migrations. Implement encrypted cloud backup/restore as a separate subsystem; never make it a prerequisite for local writes.

### 4. Automatic P2P rendezvous and network fallback

WebRTC offer/answer is currently exchanged manually out of band. ICE servers are read from `VITE_P2P_ICE_SERVERS`; the repository does not provision signaling or guarantee reachable STUN/TURN endpoints. Browser-only PWA local discovery also cannot assume arbitrary multicast support. Real Android/carrier/NAT acceptance remains necessary.

### 5. Self-hosted/LAN residue

At this baseline, `server.ts` serves the PWA in server mode plus AI and FX endpoints; it does not expose the canonical shared-sync API or an HTTP mesh spool relay. The old `mesh-node/spool-store.mjs` and its tests remain in the tree, but the inspected runtime and package scripts do not import/run that spool implementation. Treat it as candidate orphaned code, not as proof of a running relay. Remove it only after confirming all workflow, test and documentation references.

No Docker Compose/PostgreSQL/PostgREST deployment stack appears in the recursive repository tree at this baseline. Preserve Supabase migrations and Edge Function code.

## Ordered next work

1. Complete a repository-wide business mutation/P2P publication inventory. Design and test recovery for a crash after local commit but before P2P enqueue; ensure all multi-record accounting changes are covered.
2. Finish IndexedDB-primary startup hydration, retaining migration, tombstone and divergent-copy safeguards.
3. Implement encrypted Supabase Storage backup, manifest integrity verification, history and safe transactional restore; add round-trip and interrupted-upload/restore tests.
4. Implement automatic signaling and reachable STUN/TURN configuration, then test two Android devices and an optional laptop across LAN, mobile data, NAT and international-connectivity disruption.
5. Remove only verified orphaned self-hosted spool assets and stale documentation after repository-wide reference and CI checks.

## Explicit non-goals

- No local PostgreSQL, PostgREST, Docker/Caddy shared-sync server, NAS or always-on laptop.
- No Supabase requirement for local accounting reads, writes, startup or recovery.
- No claim of full three-device or physical-device acceptance from browser CI alone.
