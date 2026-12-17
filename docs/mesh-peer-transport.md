# Direct peer mesh transport

`MeshPeerTransport` implements the transport contract consumed by `MeshSyncBridge` without a central mailbox. Each device runs its own HTTPS mesh-node service. Outgoing envelopes are posted directly to the intended recipient's endpoint; inbox polling and message deletion are performed only against the local device endpoint.

## Configuration shape

```ts
const transport = new MeshPeerTransport(
  localDeviceId,
  { baseUrl: localNodeUrl, token: localNodeToken },
  {
    [peerBDeviceId]: { baseUrl: peerBNodeUrl, token: peerBAllowedSenderToken },
    [peerCDeviceId]: { baseUrl: peerCNodeUrl, token: peerCAllowedSenderToken },
  },
);
const bridge = new MeshSyncBridge(transport, workspacePassphrase, localDeviceId);
const result = await bridge.syncRound([peerBDeviceId, peerCDeviceId]);
```

The local node token is used only to poll and acknowledge the local mailbox. For outbound enqueue, the transport adds `X-Mesh-Device: <localDeviceId>`; the token entered for a peer must match the entry for this local device ID in that peer node's `MESH_PEER_TOKENS` JSON map. Configure the reverse direction separately on each node. Removing the device ID from a peer's map revokes its enqueue credential; replacing its token rotates it. Device IDs must satisfy the current transport's 1–80 character URL-safe identifier rule.

## Delivery semantics

- `syncRound` polls the local inbox first, then attempts a batch to each configured peer.
- Batch payloads are encrypted by the existing sync crypto before transport.
- A sender records a handoff after the recipient endpoint accepts the enqueue request; this is not a delivery receipt.
- The recipient emits an encrypted ACK only after the durable local inbox staging operation resolves.
- The sender marks operations delivered only after processing that authenticated ACK.
- Failed sends remain retryable; failed inbound processing leaves the message queued.

## Limits and safety

This is direct endpoint routing, not automatic multi-hop forwarding. If A cannot reach C, A cannot yet route through B. Every node must be independently reachable over trusted HTTPS. Mobile carrier CGNAT, firewalls, DNS, certificate trust, battery restrictions and OS background suspension can prevent connectivity. A PWA cannot host the Node service itself; use a separately managed host or native companion.

Per-peer bearer authorization is a transport access-control layer, not a signed device identity protocol. A compromised peer token can still submit arbitrary ciphertext. The server remains a prototype; do not expose it to the public internet or use real financial data until signed device identity, quotas, rate limiting, replay controls, atomic durable storage and security testing are implemented.

Before production, test all three pairwise paths on the intended domestic carriers, then test offline/restart/retry, duplicate delivery, conflicting financial updates, credential revocation and loss of international connectivity.
