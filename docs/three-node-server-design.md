# Three-node symmetric mesh

All three devices are peers with identical roles. No permanent master, Cloudflare, Supabase or mandatory public signaling service.

## Deployment constraints
Each node must run a reachable local service (native app or companion daemon). A browser PWA alone cannot accept inbound connections or run a persistent server in the background. Android/iOS background restrictions apply. HTTPS is required for browser secure-context features. Mobile carrier CGNAT may prevent direct inbound connections even on domestic internet. Three servers do not guarantee connectivity: use reachable addresses, IPv6 where supported, or an optional independently hosted relay if direct paths fail. A relay is not a data authority. If no path exists, queue locally until a path returns.

## Protocol
Each node has a unique device key and explicitly approved workspace membership. Exchange public keys through an authenticated pairing step. Authenticate sessions and encrypt payloads end-to-end. Discover reachable peers through manually exchanged endpoints or local discovery on the same LAN; discovery alone is not authentication. Maintain links A-B, A-C, B-C where possible. Forward encrypted envelopes over a verified path, with bounded hops, unique message IDs and replay protection. Store pending envelopes durably; acknowledge only after durable application at the intended recipient. Retry with backoff and deduplicate on receipt. Do not treat relay receipt as recipient acknowledgement.

## Accounting consistency
Replicate immutable events with stable IDs and per-device sequence numbers. Detect gaps and request missing events. Do not silently overwrite conflicting financial records. Validate balanced journal entries and use explicit correction events; define conflict handling before enabling concurrent posting. Revocation and key rotation require explicit policy.

## Acceptance
Test all three pairs, one offline node, relay via the third node, restart and retry, duplicate delivery, conflicting edits, revoked devices, and loss of international connectivity with domestic routes available. Verify actual network reachability on the intended carriers. No guarantee of background delivery when the OS suspends the app.

This document is a design, not an implemented network server.
