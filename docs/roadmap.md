# Hesab × Billion capability integration roadmap

Working branch: `integration/billion-capabilities`
Scope: bring the required Billion capabilities into Hesab. Existing Hesab business data is not a migration constraint.

## Progress snapshot

25 of 31 tracked milestones are complete (81%). This is engineering milestone progress, not a production-readiness score.

## Completed

- [x] Inspect the existing Hesab local-first data and sync architecture.
- [x] Define a symmetric three-device topology; no permanent master and no mandatory Cloudflare/Supabase dependency.
- [x] Reuse encrypted sync batches and acknowledgement cryptography.
- [x] Stage received batches in the durable local sync inbox before acknowledging them.
- [x] Process encrypted acknowledgements and update sender outbox receipts.
- [x] Add an encrypted outbound sender for pending outbox operations.
- [x] Add a symmetric sync-round orchestrator for multiple peers.
- [x] Add direct endpoint routing: send to a peer node, poll and acknowledge the local node.
- [x] Add the three-device configuration and manual sync controls to SyncWorkspace.
- [x] Add foreground-only automatic sync every 30 seconds while the PWA page is visible; avoid overlapping rounds.
- [x] Pass CI for TypeScript, repository tests, production build and PWA artifact validation on the preceding integration commits.
- [x] Enforce each prototype node's `MESH_DEVICE_ID` on inbox, enqueue and ACK routes; add isolation tests and include them in CI.
- [x] Add per-peer bearer allowlists for enqueue, sender-device headers, token rotation/revocation through node configuration, and tests; validate with green CI.
- [x] Add per-device Ed25519 key generation, non-extractable IndexedDB private-key storage, signed enqueue requests and an in-process nonce replay guard; validate signature binding and PWA build in CI.
- [x] Add PWA-mediated one-intermediary forwarding for three-node paths, preserve the original encrypted envelope, verify authenticated origin/relay/final target, and route final ACKs back through the same intermediary; add tests and pass CI.
- [x] Add atomic spool writes with file/directory fsync, immutable idempotent message IDs, durable deletion, startup cleanup of orphaned temp files, per-device message/byte quotas and per-sender enqueue rate limits; test and pass CI.
- [x] Persist accepted request nonces with exclusive file creation, fsync, bounded retention and restart tests; CI validates duplicate rejection after process recreation.
- [x] Add local spool backup/restore CLI with per-file checksums, path-traversal validation, immutable snapshots and idempotent atomic restore of mailbox and replay records.
- [x] Display a SHA-256 device-key fingerprint and support safe local Ed25519 key rotation while retaining the old key until the replacement is generated; verify rotation and fingerprint changes in CI.
- [x] Add a one-tap health check for the local node and both peer nodes, with independent per-device availability and HTTP error reporting; cover healthy and unavailable endpoints in tests.
- [x] Port the Billion-style financial due-date heatmap into Hesab's overview, with receivable/payable modes, Jalali date grouping, open-item filtering and per-day document details; add aggregation tests.
- [x] Replace the static cheque date list with an interactive Jalali cashflow calendar, monthly receivable/payable/net totals, per-day cheque details and settlement actions; validate date boundaries and aggregation with tests.
- [x] Replace seeded AR/AP dashboard balances and static aging percentages with totals and maturity-bucket distributions calculated from open invoice records; add balance aggregation tests.

- [x] Generate and validate short-lived (15-minute) Ed25519 pairing challenges with single-use random invitation IDs; expose challenge generation in SyncWorkspace. No bearer credential is embedded. This is prototype-only; reciprocal installation and coordinated revocation remain open.

## Remaining

- [x] Add opt-in spool retention/compaction with a disabled-by-default retention window, mailbox count cap and durable deletion; add automated tests. Crash-recovery acceptance testing remains open.
- [ ] Validate all three pairwise links and fallback behavior on the intended Iranian mobile carriers and during international connectivity disruption.
- [ ] Complete accounting conflict, duplicate delivery, missing-event, restart/retry and recovery acceptance tests.
- [ ] Publish and verify a standalone PWA release after real-device acceptance tests.

## Architecture constraints

- Each peer endpoint must be reachable over trusted HTTPS for direct transport.
- Carrier CGNAT, firewalls, DNS and certificate trust can prevent inbound reachability; three independent nodes do not by themselves guarantee a network path.
- A green CI validates the tested code paths, not real-world carrier connectivity, mobile background behavior or production security.


## Target data architecture (required)

Hesab uses three complementary layers. These are not alternatives:

1. **Local-first persistence — mandatory on every device**
   - Every enrolled device owns an independent, durable local database (IndexedDB) and its own local workspace data.
   - All business reads and writes must work without internet, P2P, or Supabase connectivity.
   - A successful business operation is committed locally before the UI reports success. Sync availability must never gate local writes.
   - Local outbox/journal state survives reloads, browser restarts and temporary storage/network failures. Recovery must detect divergent copies and must not silently overwrite accounting data.
   - A selected device folder is an optional per-device export/mirror, not the transactional database and not a shared network mount.

2. **Direct P2P synchronization**
   - Paired devices exchange durable operations directly when reachable, using authenticated WebRTC DataChannels.
   - The protocol must provide durable per-peer outbox/journal, acknowledgements, retry/backoff, cursors/catch-up, idempotency, tombstones, conflict preservation and safe domain-aware resolution.
   - A device continues operating locally while peers are offline; queued changes are delivered when connectivity returns.
   - Signaling/STUN/TURN may support connection establishment and transport fallback, but must not become an accounting database or persistent relay.

3. **Supabase cloud synchronization and backup**
   - Supabase remains an approved cloud path for shared-record synchronization when direct P2P is unavailable, and for encrypted backup/restore.
   - Keep the existing Supabase migrations, Edge Function shared-sync API and required client dependencies unless a verified replacement is implemented and tested.
   - Cloud sync must use the same durable operation semantics, authorization, idempotency and conflict-safety rules as P2P. Backup/restore must be encrypted, integrity-checked and recoverable.
   - Supabase is not a replacement for each device's local database and must never be required for offline reads or writes.

## Explicitly out of scope / remove

- Remove the self-hosted LAN/PostgreSQL/Docker/Caddy shared-sync server and its deployment assets, CI workflow, obsolete HTTP spool-relay endpoints, and dependencies used only by those paths.
- Do not remove device-local IndexedDB persistence, local recovery, local backups, P2P, Supabase live-sync, Supabase backup/restore, or accounting features.
- Do not retain a second synchronization architecture that competes with P2P and Supabase.

## Implementation roadmap

- [x] Define the three-layer architecture and preserve device-local offline operation as a hard requirement.
- [x] Remove the self-hosted LAN/PostgreSQL/Docker relay implementation from the P2P foundation branch.
- [x] Add the initial authenticated WebRTC DataChannel transport for paired devices.
- [ ] Verify and harden independent local persistence on every device: atomic commits, IndexedDB durability, quota/error handling, startup recovery and no sync-gated writes.
- [ ] Complete the durable per-peer P2P operation journal and delivery/acknowledgement state.
- [ ] Make business commits atomic with local records and the P2P outbox.
- [ ] Complete lifecycle-v2 receive/merge, persistence, sender emission and resolver stages in dependency order.
- [ ] Complete automatic signaling and reachable STUN/TURN configuration; validate carrier/NAT fallback.
- [ ] Complete Supabase live-sync integration as the cloud synchronization path, including offline catch-up, idempotency and conflict safety.
- [ ] Complete encrypted Supabase backup upload, read-back/integrity verification and exact restore.
- [ ] Run cross-device acceptance tests: offline local writes, P2P-only sync, Supabase-only sync, P2P-to-cloud recovery, duplicate/reordered delivery, concurrent edits, device restart and restore.
- [ ] Publish the PWA preview/release only after the above acceptance gates pass on real devices.

## Current implementation status

- PR #92 provides the initial authenticated WebRTC transport and removes the old LAN HTTP spool relay and LAN deployment assets. It is a foundation, not a production-complete sync implementation.
- PR #93 adds the durable per-peer operation journal; PR #94 adds atomic business commits with the P2P outbox. These are dependent stages and must be validated in order.
- PRs #99–#102 extend lifecycle-v2 receive, persistence, sender emission and resolution. Preserve their dependency chain.
- The existing Supabase shared-sync API is retained as a cloud synchronization path. Its behavior must be reconciled with P2P rather than deleted.
- Local-first persistence remains mandatory regardless of the state of either synchronization path.

## Acceptance invariants

- Disconnecting internet, P2P and Supabase must not prevent local reads or writes.
- A successful write must exist in the device's durable local database after reload.
- Sync failure must leave a durable pending operation, not roll back a committed local business record.
- Receiving a duplicate operation must not duplicate business records or accounting entries.
- Conflicting edits must be preserved for deterministic/domain-safe resolution; arrival order alone is not a resolution policy.
- No LAN PostgreSQL, Docker host, NAS or always-on laptop is required.
