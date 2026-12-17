# Direct peer mesh transport

`MeshPeerTransport` implements the transport contract consumed by `MeshSyncBridge` without a central mailbox. Each device runs its own HTTPS mesh-node service. Outgoing envelopes are posted directly to the intended recipient's endpoint; inbox polling and ACK deletion are performed only against the local device endpoint.

## Device identity and server configuration

The PWA creates an Ed25519 key pair for the current Hesab device ID. The private key is imported as a non-extractable WebCrypto `CryptoKey` and stored in local IndexedDB; only the public SPKI key and a short SHA-256 fingerprint are displayed for provisioning and out-of-band verification. A local key-rotation control replaces the stored key; operators must update every peer's public-key allowlist and revoke the old key manually. Copy that public key into `MESH_PEER_PUBLIC_KEYS` on each peer node that should accept this device. The peer's unique bearer token must also be present in that node's `MESH_PEER_TOKENS` map under the same device ID.

Each outbound `POST /enqueue` carries the device ID, timestamp, random nonce and Ed25519 signature. The signature binds method, path, timestamp, nonce and SHA-256 of the exact serialized body. The server requires both the bearer credential and signature. Configure the reverse direction separately. Revoke a peer by removing its ID from both maps; restart the node after changing configuration.

## One-relay three-device route

The PWA can optionally configure one final destination and one intermediary device. For A-to-C through B, A wraps the original encrypted batch in a bounded relay envelope addressed to B. B validates the authenticated origin and forwards the unchanged envelope to C. C unwraps it only when the authenticated sender is B and the final target is C. The encrypted ACK follows the reverse route: C sends an ACK envelope via B to A. The intermediary never decrypts accounting data and its enqueue acceptance is not treated as final delivery. Configure the route on A as target C via B, and on C as target A via B; leave relay-route fields empty on B, which needs direct endpoints for A and C.

The relay is deliberately limited to one intermediary (`hopCount=1`, `maxHops=2`) and the origin, intermediary and target must all be distinct. The relay wrapper is validated at each endpoint, while the inner sync batch/ACK remains end-to-end encrypted and its source/target identities are checked after decryption.

## Delivery semantics

- `syncRound` polls the local inbox first, then attempts a batch to each configured peer.
- Batch payloads are encrypted by the existing sync crypto before transport.
- A sender records a handoff after the recipient endpoint accepts the enqueue request; this is not a delivery receipt.
- The recipient emits an encrypted ACK only after the durable local inbox staging operation resolves.
- The sender marks operations delivered only after processing that authenticated ACK.
- Failed sends remain retryable; failed inbound processing leaves the message queued.

## Limits and safety

The relay requires A to reach B and B to reach C; it does not solve the case where B is offline or B cannot reach C. Every configured peer endpoint must be reachable over trusted HTTPS. Carrier CGNAT, firewalls, DNS, certificate trust, battery restrictions and OS background suspension can prevent connectivity. A PWA cannot host the Node service itself; use a separately managed host or native companion.

Accepted nonces are persisted in the node's private replay directory with a bounded retention window, so a process restart does not reset the replay history. The per-sender rate limiter remains in-memory. The server remains a prototype; do not expose it to the public internet or use real financial data until signed pairing, durable replay controls, quotas, rate limiting, atomic durable storage, backup and security testing are complete.

Before production, test all three pairwise paths on the intended domestic carriers, then test offline/restart/retry, duplicate delivery, conflicting financial updates, credential revocation and loss of international connectivity.
