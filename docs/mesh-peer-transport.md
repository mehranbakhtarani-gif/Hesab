# Direct peer mesh transport

`MeshPeerTransport` implements the transport contract consumed by `MeshSyncBridge` without a central mailbox. Each device runs its own HTTPS mesh-node service. Outgoing envelopes are posted directly to the intended recipient's endpoint; inbox polling and message deletion are performed only against the local device endpoint.

## Configuration shape

```ts
const transport = new MeshPeerTransport(
  localDeviceId,
  { baseUrl: localNodeUrl, token: localNodeToken },
  {
    [peerBDeviceId]: { baseUrl: peerBNodeUrl, token: peerBNodeToken },
    [peerCDeviceId]: { baseUrl: peerCNodeUrl, token: peerCNodeToken },
  },
);
const bridge = new MeshSyncBridge(transport, workspacePassphrase, localDeviceId);
const result = await bridge.syncRound([peerBDeviceId, peerCDeviceId]);
```

Use distinct high-entropy credentials per node. Do not commit endpoint credentials or workspace passphrases. Device IDs must satisfy the current transport's 1–80 character URL-safe identifier rule.

## Delivery semantics

- `syncRound` polls the local inbox first, then attempts a batch to each configured peer.
- Batch payloads are encrypted by the existing sync crypto before transport.
- A sender records a handoff after the recipient endpoint accepts the enqueue request; this is not a delivery receipt.
- The recipient emits an encrypted ACK only after the durable local inbox staging operation resolves.
- The sender marks operations delivered only after processing that authenticated ACK.
- Failed sends remain retryable; failed inbound processing leaves the message queued.

## Limits and safety

This is direct endpoint routing, not automatic multi-hop forwarding. If A cannot reach C, A cannot yet route through B. Every node must be independently reachable over trusted HTTPS. Mobile carrier CGNAT, firewalls, DNS, certificate trust, battery restrictions and OS background suspension can prevent connectivity. A PWA cannot host the Node service itself; use a separately managed host or native companion.

The current mesh-node server still uses a shared bearer token per node and is explicitly a prototype. Do not expose it to the public internet or use real financial data until per-device authorization, quotas, rate limiting, replay controls, atomic durable storage, key rotation and security testing are implemented.

Before production, test all three pairwise paths on the intended domestic carriers, then test offline/restart/retry, duplicate delivery, conflicting financial updates, credential revocation and loss of international connectivity.
