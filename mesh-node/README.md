# Mesh node prototype

Run the same Node.js service on each of three reachable devices (or companion hosts). No cloud provider is required. Requires Node.js 20+, a TLS certificate trusted by clients for each hostname, and reachable network endpoints.

Set MESH_TLS_KEY and MESH_TLS_CERT to certificate file paths, MESH_TOKEN to this node's private local token (at least 32 random characters), MESH_DEVICE_ID to this node's exact Hesab device ID, MESH_ORIGIN to the exact PWA origin, and MESH_PEER_TOKENS to a JSON object mapping each allowed sender device ID to a unique random token of at least 32 characters. Example: {"device-A":"<random-token-for-A>","device-C":"<random-token-for-C>"}. Run node mesh-node/server.mjs. Keep secrets outside Git. Each node needs its own persistent private storage directory.

The local MESH_TOKEN is used only for this node's /health, /inbox and /ack endpoints. A remote sender posts /enqueue with Authorization: Bearer <its-peer-token> and X-Mesh-Device: <sender-device-id>. The receiver validates that exact device/token pair against MESH_PEER_TOKENS. The PWA's token field for a peer must match the token configured for the local device ID in that peer's MESH_PEER_TOKENS map. Configure the reverse direction independently on every node. Removing a sender from the map revokes its enqueue credential; replacing its token rotates the credential. Restart the service after changing environment configuration.

Endpoints: authenticated GET /health, GET /inbox?device=ID, POST /enqueue with {to,id,ciphertext}, POST /ack with {to,id}. The server stores opaque strings; it does NOT encrypt them. Clients must encrypt and authenticate payloads before sending. Each node enforces its configured MESH_DEVICE_ID for inbox, enqueue and ACK. ACK must be sent only after durable application.

## Not production-ready
Per-peer bearer authorization is a transport access-control layer, not a cryptographic device identity or signed pairing protocol. It does not prevent an authorized peer from submitting arbitrary ciphertext or protect against a compromised peer credential. This is a transport prototype, not a complete mesh; peer discovery and automatic multi-hop routing are not implemented. Add signed device identities, quotas, rate limits, replay protection, durable atomic writes and recovery, certificate provisioning and security testing. Do not expose this prototype publicly or use real financial data.

A phone browser cannot host this Node service. Android requires a native companion or suitable managed runtime; iOS background restrictions make continuous hosting unreliable. CGNAT can prevent inbound access. Test domestic carrier connectivity and certificate trust on the actual devices. Without a reachable path, keep changes queued locally.
