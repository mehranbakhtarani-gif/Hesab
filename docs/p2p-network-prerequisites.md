# P2P network prerequisites

## Current transport

- Device pairing is authenticated with WebCrypto.
- WebRTC offer/answer signaling is exchanged manually as JSON (copy/paste or QR); no signaling server is deployed.
- Business operations are stored locally before delivery and retained per peer until acknowledged.
- Large operations are fragmented into bounded WebRTC DataChannel frames and reassembled before application.
- No TURN relay is configured or deployed.

## ICE configuration

The application reads `VITE_P2P_ICE_SERVERS` as a JSON array of RTCIceServer objects, for example:

```json
[
  { "urls": ["stun:stun.example.internal:3478"] }
]
```

Use only an ICE service that is reachable from the networks where the devices operate. For domestic-only operation during international connectivity outages, the configured STUN service must itself be reachable domestically. Do not copy the example hostname; it is illustrative.

With no ICE servers configured, the browser gathers host candidates only. This can work on the same LAN or when a peer has a directly reachable public address, but it does not guarantee connectivity across separate NATs.

Some symmetric-NAT and restrictive-firewall combinations require TURN. TURN relays traffic and is intentionally not configured in this serverless direct-P2P design. Such network pairs may not connect without changing the architecture.

## Acceptance gate

Before claiming cross-network or domestic-outage readiness, test:
1. Two Android devices on the same Wi-Fi.
2. Two Android devices on separate mobile/carrier networks.
3. Two devices with international routes unavailable but the configured domestic ICE service reachable.
4. App background/resume, dropped connection, retry, and operation ACK recovery.
5. A network pair that requires TURN; document that it is unsupported rather than claiming success.

A successful TypeScript build or browser test does not prove carrier/NAT reachability. Physical device acceptance is required.
