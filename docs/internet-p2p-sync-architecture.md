# Hesab Internet P2P Sync — Target Architecture

## Product decision

Hesab has one logical workspace replicated across up to three enrolled devices (Android phones and laptop/desktop PWA). Every device keeps its own durable local copy. Cross-device synchronization has two supported paths: direct authenticated P2P/WebRTC when peers can connect, and Supabase shared sync when direct peers are unavailable or offline. Supabase also provides encrypted backup and restore. Neither path replaces local-first operation, and Supabase is not used for WebRTC signaling or as a transient relay.

No LAN router, local PostgreSQL, Docker host, NAS, or always-on laptop is required.

## Runtime model

- Every enrolled device is a full peer and keeps its own durable IndexedDB copy.
- Any device may originate changes; there is no permanently designated phone-server.
- When peers are online, changes are exchanged directly over WebRTC DataChannels.
- A small signaling endpoint exchanges SDP/ICE connection setup only. It must not persist accounting records.
- STUN is used for direct connectivity. TURN is a transport fallback for carrier NAT / symmetric NAT cases; relayed packets are transient transport, not a database or backup.
- If all other peers are offline, a device continues locally and queues outgoing operations. Peers converge when connectivity returns.
- A peer can only receive changes while it or another forwarding peer is online. No design can deliver to a powered-off phone instantly.

## Pairing and device identity

- Support three enrolled device identities, with labels editable by the workspace owner; do not hard-code a laptop as mandatory.
- Pair using a short-lived, single-use QR/invite code. Authenticate the peer and bind its public key to the workspace.
- Persist device private keys in platform-protected storage where available; never export credentials in backup.
- Revoke a device and reject its future handshakes and operations.
- Sign operations and authenticate peer sessions. Do not trust a device ID supplied without proof of possession.

## Replication protocol

- Treat local writes as durable, uniquely identified operations in an IndexedDB outbox before acknowledging success to the UI.
- Each operation has workspace ID, operation UUID, device ID, monotonic per-device sequence, entity key, entity ID, base version, schema version, payload/tombstone, and integrity/authentication data.
- Deduplicate by operation UUID; replay must be idempotent.
- Exchange per-device cursors and missing operation ranges after reconnect; do not rely on a one-shot full snapshot.
- Apply received operations transactionally to the local database and advance cursors only after durable commit.
- Use explicit domain conflict policies. Accounting vouchers, stock/FIFO allocations, bank reconciliation confirmations, and fiscal-period locks must never use blind last-write-wins. Preserve both conflicting intents and require deterministic validation or user review.
- A confirmed voucher/bank-line assignment must be globally unique within the workspace; concurrent attempts must produce a visible conflict rather than double assignment.
- Tombstones and deletion propagation must be versioned and retained until all enrolled peers have acknowledged the relevant cursor (or an explicit retention/repair policy applies).
- Full snapshot exchange is a repair/bootstrap path, not the normal sync mechanism.

## Supabase cloud synchronization and backup

- Keep the existing authenticated Supabase Edge Function/shared-sync API and Postgres migrations as the cloud synchronization path for shared business records.
- Supabase sync must be idempotent, versioned, device-authenticated and conflict-aware. It must not silently overwrite divergent accounting records or advance cursors before durable local commit.
- Direct P2P and Supabase sync operate over the same logical operation/record model. Local commits remain available when either network path is unavailable; pending work is retried when connectivity returns.
- Do not use Supabase as WebRTC signaling or as a transient packet relay. P2P signaling and ICE configuration are separate transport concerns.
- Supabase Storage also contains encrypted backup objects and manifests. Client encrypts backup before upload; encryption keys are protected separately and never stored beside ciphertext.
- Backup manifests include workspace identifier, backup ID, schema version, creation time, device ID, ciphertext size, and cryptographic digest.
- Upload uses temporary object then verified finalization; incomplete uploads are not shown as valid backups.
- Restore verifies manifest, digest, decryption, schema and accounting invariants before any local replacement.
- Restore is transactional and creates a pre-restore safety snapshot. Backup history, retention, delete and restore are explicit user-controlled actions.
- Supabase availability is not a prerequisite for local reads, writes, or app startup.

## LAN implementation disposition

The self-hosted PostgreSQL / Docker / Caddy / local-LAN deployment track is out of scope for this product requirement. Keep its existing PR unmerged and do not merge its deployment-specific changes into the product branch. Reuse only independently useful, transport-neutral validation and durability code after review. The previous LAN rollout document is superseded by this document.

## Acceptance criteria

1. Three peers (two Android phones and one laptop/desktop browser) pair without a LAN server.
2. A write reaches other connected peers directly over P2P when possible; the same shared change can also synchronize through Supabase when peers are not directly reachable.
3. Direct WebRTC is preferred; when direct ICE fails, TURN fallback connects and sync still succeeds.
4. Offline edits remain durable through reload/app restart and converge after reconnect.
5. Duplicate delivery, out-of-order delivery, reconnect, and replay do not duplicate records or accounting effects.
6. Simultaneous edits and accounting invariants produce visible, recoverable conflicts; no silent overwrite or duplicate voucher allocation.
7. Revoked devices cannot reconnect or submit operations.
8. Supabase live-sync requests contain only authorized shared business changes and advance durable cursors idempotently; direct P2P operation remains functional without Supabase. Backup/restore uses encrypted Supabase Storage objects.
9. Backup round-trip verifies ciphertext digest, decryption, schema validation, and exact restore.
10. CI includes deterministic multi-peer browser tests; final acceptance includes two real Android devices and a laptop on ordinary internet/mobile data.

## Delivery sequence

1. Isolate and remove product dependency on LAN server setup from the target branch; preserve main and existing PR history.
2. Audit existing P2P mesh, relay, identity, pairing and IndexedDB outbox code; retain only verified transport-neutral components.
3. Implement secure signaling and WebRTC direct/TURN fallback.
4. Implement operation log, cursors, idempotent replay and domain conflict policies.
5. Integrate all shared business record types, including bank reconciliation, without leaking local-only preferences or credentials.
6. Harden Supabase shared sync as the cloud replication path, then complete encrypted Supabase Storage backup/restore as a separate subsystem.
7. Add three-peer browser tests and run physical Android/laptop acceptance.

## Non-goals

- No local PostgreSQL server, Docker, Caddy, router-hosted service, or LAN-only deployment.
- No Supabase dependency for local accounting reads/writes or app startup; cloud sync may pause without affecting local work.
- No assumption that one phone is always online or is a permanent server.


## Clarified operating model: two managers + optional laptop

- The two manager phones are equal-authority peers in one shared workspace. Neither is the permanent host or master.
- A laptop/browser may be enrolled as a third peer; it is not required for operation.
- Supabase is the cloud shared-sync path and encrypted backup/restore service. It is not used for WebRTC rendezvous/signaling or transient packet relay.
- Both phones must discover and synchronize with each other over a local network even when international internet is unavailable. LAN discovery should support mDNS/Bonjour where available, plus QR/manual local endpoint fallback; Android browser/PWA multicast limitations mean a small native companion or installed local agent may be needed for reliable discovery. Do not promise universal mDNS support from a browser-only PWA.
- For internet connectivity (including domestic/national internet), use multiple rendezvous options: direct local discovery first, then configurable signaling endpoints reachable on that network, and WebRTC direct connectivity with STUN/TURN when reachable. Signaling/TURN are transport infrastructure only, not a canonical data store.
- Critical constraint: domestic-only connectivity cannot reach infrastructure hosted outside that network. To keep internet P2P functioning during international-internet outages, discovery/signaling and TURN fallback must have endpoints hosted/reachable inside the domestic network, or direct LAN discovery must establish the session without them. The app must gracefully report unavailable peers rather than pretend to sync.
- Use encrypted/authenticated peer sessions; only enrolled managers and the optional laptop can join. Define owner/admin roles and revocation without making one phone the single point of failure.
- If simultaneous edits touch the same accounting invariant, both peers retain the operations and surface a deterministic conflict. A local-first design cannot promise instant convergence while devices are disconnected; it promises durable edits and eventual convergence after contact.


## Implementation status and connection configuration

The repository now has an initial authenticated WebRTC DataChannel transport. The first connection currently uses a manual offer/answer exchange in the P2P settings screen. The signaling payload is exchanged out of band; it is not stored in Supabase or a relay queue. When no ICE server configuration is supplied, the browser attempts host-candidate connectivity only, which is suitable only when the network permits direct peer reachability (commonly the same Wi-Fi, subject to browser/network restrictions).

For internet traversal, configure `VITE_P2P_ICE_SERVERS` as a JSON array of standard `RTCIceServer` objects. For domestic-only connectivity, the STUN/TURN endpoints and any automatic signaling service must themselves be reachable inside that domestic network. The repository does not provision or host those endpoints. Do not configure public international STUN/TURN as the only route and claim domestic outage resilience.

Browser PWA constraints:
- A browser PWA cannot open arbitrary UDP multicast sockets or run a background discovery daemon. Automatic local discovery requires a supported platform facility or a separately deployed discovery service.
- Manual SDP exchange can establish a direct peer channel without a signaling server, but it is not automatic peer discovery.
- WebRTC channels are ephemeral. After process suspension, reload, or network change, the connection must be re-established and the durable operation outbox replayed. The current implementation does not yet complete that durable replay protocol.

## Supervisor backup responsibility

- A supervisor account may initiate and inspect backups without becoming a workspace master or live-sync server.
- A verified full backup must include every canonical business collection and relationship, bank reconciliation mappings and decisions, inventory/FIFO layers, voucher and audit history, fiscal locks, tombstones, operation log, replication cursors, and schema/version metadata.
- Backup creation is a consistent snapshot: pause or snapshot the local transaction boundary, serialize the complete workspace, encrypt client-side, calculate a cryptographic digest, upload to Supabase Storage, then read back/verify the stored object and manifest before marking it valid.
- Private signing keys, pairing tokens, session tokens, device secrets and local unlock credentials must never be included in the backup.
- Restore validates ciphertext digest, decryption, schema compatibility, all accounting invariants and cross-record references before changing local data. It first creates a safety snapshot and only then performs an atomic local replacement.
- Supervisor backup permission does not imply permission to alter accounting records or revoke manager devices. Manager approval is required for destructive restore or replacement.


## Per-device workspace folders

Each enrolled device may select its own local folder. The browser stores the granted directory handle in IndexedDB and writes a complete workspace snapshot to `hesab-workspace.json` in that folder after successful local commits. The selected folder is a per-device durable mirror; it is not a shared network mount and it does not replace IndexedDB as the transactional runtime database.

When the browser remains open and foregrounded, the app polls the selected file for external edits. An external edit is surfaced for explicit review and restore; it is not silently imported because replacing a complete accounting snapshot could overwrite concurrent manager edits. The folder mirror is optional and its write failure must never roll back a successfully committed local transaction.

The File System Access API is not consistently available to Android PWA browsers, and a PWA cannot guarantee background folder watching while suspended. Devices without the API need a native Android/Desktop filesystem adapter for true user-selected folders and background observation. Folder selection and mirroring do not by themselves implement peer-to-peer replication: the P2P operation log, acknowledgements, offline catch-up and domain conflict resolution remain separate required work.
