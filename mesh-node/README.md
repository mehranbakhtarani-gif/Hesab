# Mesh node prototype

Run the same Node.js service on each of three reachable devices (or companion hosts). No cloud provider is required. Requires Node.js 20+, a TLS certificate trusted by clients for each hostname, and reachable network endpoints.

Configure MESH_TLS_KEY, MESH_TLS_CERT, MESH_TOKEN (at least 32 random characters), MESH_DEVICE_ID and MESH_ORIGIN. Peer credentials can be supplied through MESH_PEER_TOKENS and MESH_PEER_PUBLIC_KEYS, or loaded together from a durable JSON file using MESH_PEER_REGISTRY_FILE. When the file option is set it takes precedence over the environment maps; a missing file starts with an empty registry, while a corrupt file fails closed. Protect the file and its parent directory as secrets. Both peer maps are JSON objects keyed by the exact sender device ID. MESH_PEER_TOKENS maps each sender to its unique random bearer token (at least 32 characters). MESH_PEER_PUBLIC_KEYS maps each sender to the base64 DER/SPKI Ed25519 public key displayed in that sender's Hesab Sync screen. Example shapes: {"device-A":"<random-token-for-A>"} and {"device-A":"<base64-ed25519-spki-for-A>"}. Run node mesh-node/server.mjs. Set optional MESH_MAX_MESSAGES_PER_DEVICE (default 1000), MESH_MAX_BYTES_PER_DEVICE (default 20 MiB) and MESH_MAX_ENQUEUES_PER_MINUTE (default 120). Keep secrets outside Git. Each node needs its own persistent private storage directory.

The local MESH_TOKEN is used only for this node's /health, /inbox and /ack endpoints. A remote sender posts /enqueue with its peer bearer token plus X-Mesh-Device, X-Mesh-Timestamp, X-Mesh-Nonce and X-Mesh-Signature. The Ed25519 signature covers HTTP method, path, timestamp, nonce and SHA-256 of the exact request body. The receiver requires both the sender's allowlisted bearer token and valid public-key signature. The PWA generates a device key pair; the private CryptoKey is stored non-extractable in this device's IndexedDB, while the public key and a short SHA-256 fingerprint are displayed for out-of-band verification and peer server configuration. The Sync screen can rotate the local key; after rotation, replace its public key in every peer node and remove the old authorization. Configure the reverse direction independently on every node. Remove a sender from both maps to revoke it; rotate its bearer token and public key to replace credentials. When using environment maps, restart the service after changing configuration. The registry file is loaded at startup; authenticated `POST /pairing/challenge`, `POST /pairing/accept` and `POST /pairing/revoke` endpoints are wired. Run the challenge/accept process in both directions. Each receiving node issues its own bearer token; transfer it to the remote device only over a separate trusted channel. The authenticated `/pairing/recover` endpoint can return the currently installed token for the exact invitation/device/fingerprint for up to 24 hours after acceptance. Repeating the same acceptance is idempotent after a lost response. Automatic reciprocal-completion tracking and coordinated remote revocation remain pending.

Endpoints: authenticated GET /health, GET /inbox?device=ID, POST /enqueue with {to,id,ciphertext}, POST /ack with {to,id}. The server stores opaque strings; it does NOT encrypt them. Spool writes use a private temporary file, fsync and atomic no-overwrite link, followed by directory fsync. Repeated identical message IDs are idempotent; a reused ID with different content returns a conflict. Per-device message/byte quotas and persistent per-sender enqueue rate limits reject excess traffic, including after process restarts. Clients must encrypt and authenticate payloads before sending. Each node enforces its configured MESH_DEVICE_ID for inbox, enqueue and ACK. ACK must be sent only after durable application.

## Security scope and limitations
Ed25519 signatures authenticate the configured device key and bind each enqueue to its exact body and route. Accepted nonces and per-sender enqueue rate windows are persisted with exclusive creation or atomic replacement and directory fsync, so process restarts do not reset replay protection or rate limits. Bearer credentials remain an additional transport access-control layer. Local signed pairing and one-time challenge consumption are implemented, but automatic reciprocal completion, coordinated remote revocation and real three-device crash-recovery acceptance remain pending. Hardware-backed key storage, coordinated key rotation and native background execution are not implemented. Spool retention/compaction is available as an opt-in operator setting. Do not expose this prototype publicly or use real financial data.

The PWA supports a bounded one-intermediary route for a three-device topology. Configure A's final destination C via B, configure C's ACK destination A via B, and leave B's relay-route fields empty while giving B direct endpoints for A and C. B forwards the signed, end-to-end encrypted relay envelope unchanged; it does not decrypt accounting content. The path requires A-to-B and B-to-C reachability and does not work if B is offline. It is not a general peer-discovery or arbitrary multi-hop routing protocol. A phone browser cannot host this Node service. Android requires a native companion or suitable managed runtime; iOS background restrictions make continuous hosting unreliable. CGNAT can prevent inbound access. Test domestic carrier connectivity and certificate trust on the actual devices. Without a reachable path, keep changes queued locally.

## Local spool backup and restore

Stop the mesh node before running a backup or restore so the snapshot is consistent. Back up the entire node spool (mailbox plus replay history) to a file outside the spool directory:

```sh
node mesh-node/backup-cli.mjs backup ./mesh-spool ./secure-backups/node-a-2026-12-18.json
node mesh-node/backup-cli.mjs restore ./secure-backups/node-a-2026-12-18.json ./mesh-spool
```

Backup files are created with restrictive permissions and checksums for every included file. Restore validates all paths and checksums before writing, uses atomic immutable writes, and refuses conflicting message IDs. Keep backups encrypted at rest and protected; although message bodies are end-to-end encrypted, backup metadata still contains device IDs and replay state.


### Mailbox retention and compaction

```bash
MESH_SPOOL_RETENTION_DAYS=30
```

The default is `0` (disabled), so queued messages are never removed by age unless the operator explicitly configures a retention window. On startup, each device mailbox is compacted: messages older than the configured number of days are deleted, then the oldest remaining messages are removed if the mailbox exceeds `MESH_MAX_MESSAGES_PER_DEVICE`. Configure retention only after defining the maximum acceptable offline/recovery window; expired queued messages may represent undelivered operations and cannot be recovered from the node after deletion. The compaction writes directory metadata durably. This does not replace business-level reconciliation or an external backup.


The authenticated `POST /pairing/revoke` endpoint removes both local credentials for the specified peer and refreshes the in-memory allowlist. Optional `MESH_REMOTE_ADMIN_ENDPOINTS` is a JSON object mapping every remaining peer node ID to `{ "baseUrl": "https://node.example:8443", "operatorToken": "<that node's separate MESH_TOKEN>" }`. The service uses these operator-only credentials to propagate the same revocation to every remaining peer; it never reuses peer sender tokens. Missing endpoints, failed requests or timeouts return `remotePropagation: "pending"` with per-peer status. A propagated request is local-only on the receiving node to prevent recursive fan-out. Without complete endpoint coverage, verify each node manually and do not claim global revocation.


### Durable sync retry schedule

The browser outbox stores `nextRetryAt` and an attempt counter in IndexedDB. Failed sends and unacknowledged handoffs use capped exponential backoff (15 seconds, doubling per attempt, capped at one hour); a retry is not selected before its due time. A valid peer ACK clears the retry schedule. The state survives database close/reopen and remains separate from the server mailbox retention policy. This does not yet make an intermediary relay autonomous while its PWA is suspended.


Remote `GET /health` probes authenticated with a peer token must also carry a valid Ed25519 request signature bound to method, path, timestamp, nonce and the empty request body. The local operator token may still probe the local node directly. Peer nonces are replay-checked and persisted by the node.
