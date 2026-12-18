# Hesab × Billion capability integration roadmap

Working branch: `integration/billion-capabilities`
Scope: bring the required Billion capabilities into Hesab. Existing Hesab business data is not a migration constraint.

## Progress snapshot

29 of 33 tracked milestones are complete (88%). This is engineering milestone progress, not a production-readiness score.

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

- [ ] Complete reciprocal pairing: public challenges are registered through an operator-authenticated endpoint; the responder creates a signed offer containing no bearer token; the receiver validates signature and independently approved fingerprint, consumes the challenge once, generates its own bearer token, atomically installs that token with the responder key and refreshes its live allowlist. Repeat the challenge/accept flow in the reverse direction to establish both paths. Bilateral peer health probes now verify Ed25519 signatures and persistent replay protection. Lost-response token recovery is now supported by a 24-hour authenticated `/pairing/recover` receipt; repeated acceptance of the same invitation reuses the already-installed token after interruption. Coordinated remote revocation now fans out to every remaining peer in the local registry when `MESH_REMOTE_ADMIN_ENDPOINTS` contains distinct HTTPS operator credentials; missing endpoints and failed requests remain pending. The authenticated `/pairing/reciprocal-status` endpoint now returns a durable status produced by a Node-side background monitor, polling configured remote operator endpoints every 60 seconds by default and persisting the result independently of the PWA. Physical three-device acceptance and automatic creation of missing reverse pairings remain open. The step-by-step device test matrix is documented in [THREE-DEVICE-ACCEPTANCE.md](../mesh-node/THREE-DEVICE-ACCEPTANCE.md). See [mesh-pairing-protocol.md](./mesh-pairing-protocol.md).
- [x] Persist exponential retry/backoff timestamps for sync outbox failures and unacknowledged handoffs; defer resend until due, clear the schedule after ACK, and verify state survives IndexedDB close/reopen.
- [x] Add autonomous relay queue recovery on the intermediary Node service: verify the origin request on receipt, persist the signed relay body, forward through a separately configured relay-operator credential, retain the mailbox record until the target confirms durable enqueue, and persist exponential retry deadlines across restarts. Tests cover success, duplicate confirmation, missing target, invalid envelope and restart-safe backoff. The Node host must remain running; this does not install a native Android/iOS companion.
- [x] Add opt-in spool retention/compaction with a disabled-by-default retention window, mailbox count cap and durable deletion; add automated tests. Crash-recovery acceptance testing remains open.
- [ ] Add background-capable native companion/service integration; a PWA timer cannot guarantee work while the OS suspends the app.
- [ ] Validate all three pairwise links and fallback behavior on the intended Iranian mobile carriers and during international connectivity disruption.
- [x] Complete accounting sync acceptance coverage for financial conflicts, duplicate inbox delivery, causal gaps/missing events, restart/retry and local recovery; covered by repository, protocol, conflict and delivery test suites.
- [x] Add an automated three-node A→B→C relay and C→B→A encrypted-ACK simulation, including intermediary restart boundaries, target duplicate idempotency and durable spool assertions. This is a deterministic protocol simulation, not physical-device, TLS or carrier acceptance.
- [ ] Publish and verify a standalone PWA release after real-device acceptance tests.

## Architecture constraints

- Each peer endpoint must be reachable over trusted HTTPS for direct transport.
- Carrier CGNAT, firewalls, DNS and certificate trust can prevent inbound reachability; three independent nodes do not by themselves guarantee a network path.
- A PWA-mediated one-hop route through one configured intermediary is implemented for three devices. It requires the origin-to-intermediary and intermediary-to-target links to be reachable; it is not an autonomous background relay.
- The current Node service is a prototype. Do not expose it publicly or use it for real financial data until the remaining security and durability work is complete.
- A green CI validates the tested code paths, not real-world carrier connectivity, mobile background behavior or production security.
