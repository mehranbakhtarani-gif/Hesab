# Hesab × Billion capability integration roadmap

Working branch: `integration/billion-capabilities`
Scope: bring the required Billion capabilities into Hesab. Existing Hesab business data is not a migration constraint.

## Progress snapshot

11 of 18 tracked milestones are complete (61%). One additional security milestone is implemented in code and awaiting CI verification. This is engineering milestone progress, not a production-readiness score.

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

## In verification

- [ ] Enforce node-scoped mailbox access using `MESH_DEVICE_ID`; add Node tests and run them in CI. The implementation and tests are committed; the CI run for the workflow change is pending.

## Remaining

- [ ] Implement authenticated device identity, per-peer authorization, credential rotation and revocation; node-scoped bearer tokens are only a basic mailbox boundary.
- [ ] Implement bounded multi-hop forwarding through the third node with deduplication, hop limits and replay protection.
- [ ] Implement robust durable spool storage, atomic writes, quotas, rate limiting, backup and crash recovery.
- [ ] Add background-capable native companion/service integration; a PWA timer cannot guarantee work while the OS suspends the app.
- [ ] Validate all three pairwise links and fallback behavior on the intended Iranian mobile carriers and during international connectivity disruption.
- [ ] Complete accounting conflict, duplicate delivery, missing-event, restart/retry and recovery acceptance tests.
- [ ] Publish and verify a standalone PWA release after real-device acceptance tests.

## Architecture constraints

- Each peer endpoint must be reachable over trusted HTTPS for direct transport.
- Carrier CGNAT, firewalls, DNS and certificate trust can prevent inbound reachability; three independent nodes do not by themselves guarantee a network path.
- Current direct transport does not relay through a third peer. If a route is unavailable, the sender must retain operations locally for retry.
- The current Node service is a prototype. Do not expose it publicly or use it for real financial data until the remaining security and durability work is complete.
- A green CI validates the tested code paths, not real-world carrier connectivity, mobile background behavior or production security.
