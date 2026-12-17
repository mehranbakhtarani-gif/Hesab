# Direct peer mesh transport

`MeshPeerTransport` implements the transport contract consumed by `MeshSyncBridge` without a central mailbox. Each device runs its own HTTPS mesh-node service. Outgoing envelopes are posted directly to the intended recipient's endpoint; inbox polling and ACK deletion are performed only against the local device endpoint.

## Device identity and server configuration

The PWA creates an Ed25519 key pair for the current Hesab device ID. The private key is imported as a non-extractable WebCrypto `CryptoKey` and stored in local IndexedDB; only the public SPKI key is displayed for provisioning. Copy that public key into `MESH_PEER_PUBLIC_KEYS` on each peer node that should accept this device. The peer's unique bearer token must also be present in that node's `MESH_PEER_TOKENS` map under the same device ID.

Each outbound `POST /enqueue` carries the device ID, timestamp, random nonce and Ed25519 signature. The signature binds method, path, timestamp, nonce and SHA-256 of the exact serialized body. The server requires both the bearer credential and signature. Configure the reverse direction separately. Revoke a peer by removing its ID from both maps; restart the node after changing configuration.

## Delivery semantics

- `syncRound` polls the local inbox first, then attempts a batch to each configured peer.
- Batch payloads are encrypted by the existing sync crypto before transport.
- A sender records a handoff after the recipient endpoint accepts the enqueue request; this is not a delivery receipt.
- The recipient emits an encrypted ACK only after the durable local inbox staging operation resolves.
- The sender marks operations delivered only after processing that authenticated ACK.
- Failed sends remain retryable; failed inbound processing leaves the message queued.

## Limits and safety

This is direct endpoint routing, not automatic multi-hop forwarding. If A cannot reach C, A cannot yet route through B. Every peer endpoint must be independently reachable over trusted HTTPS. Carrier CGNAT, firewalls, DNS, certificate trust, battery restrictions and OS background suspension can prevent connectivity. A PWA cannot host the Node service itself; use a separately managed host or native companion.

The nonce replay cache is in-memory and is lost on server restart; timestamp validation limits the replay window but does not provide durable replay history. The server remains a prototype; do not expose it to the public internet or use real financial data until signed pairing, durable replay controls, quotas, rate limiting, atomic durable storage, backup and security testing are complete.

Before production, test all three pairwise paths on the intended domestic carriers, then test offline/restart/retry, duplicate delivery, conflicting financial updates, credential revocation and loss of international connectivity.
