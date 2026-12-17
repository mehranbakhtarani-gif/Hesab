# Mesh node prototype

Run the same Node.js service on each of three reachable devices (or companion hosts). No cloud provider is required. Requires Node.js 20+, a TLS certificate trusted by clients for each hostname, and reachable network endpoints.

Set MESH_TLS_KEY and MESH_TLS_CERT to certificate file paths, MESH_TOKEN to a randomly generated shared secret of at least 32 characters, MESH_ORIGIN to the exact PWA origin, and optionally MESH_DIR and PORT. Run node mesh-node/server.mjs. Keep secrets outside Git. Each node needs its own persistent private storage directory.

Endpoints: authenticated GET /health, GET /inbox?device=ID, POST /enqueue with {to,id,ciphertext}, POST /ack with {to,id}. Use Authorization: Bearer TOKEN. The server stores opaque strings; it does NOT encrypt them. Clients must encrypt and authenticate payloads before sending. ACK must be sent only after durable application.

## Not production-ready
This is a transport prototype, not a complete mesh. It does not yet integrate with the PWA, perform peer discovery, enforce per-device authorization, implement end-to-end cryptography or route messages automatically. A shared token grants access to all queues on a node; replace with device-specific authenticated authorization before production. Add quotas, rate limits, replay protection, durable atomic writes and recovery, certificate provisioning and security tests. Do not expose this prototype publicly or use real financial data.

A phone browser cannot host this Node service. Android requires a native companion or suitable managed runtime; iOS background restrictions make continuous hosting unreliable. CGNAT can prevent inbound access. Test domestic carrier connectivity and certificate trust on the actual devices. Without a reachable path, keep changes queued locally.
