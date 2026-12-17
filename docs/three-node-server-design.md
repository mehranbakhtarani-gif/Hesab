# Three-node symmetric mesh

All three devices are peers with identical roles. No permanent master, Cloudflare, Supabase or mandatory public signaling service.

## Deployment constraints
Each node must run a reachable local service (native app or companion daemon). A browser PWA alone cannot accept inbound connections or run a persistent server in the background. Android/iOS background restrictions apply. HTTPS is required for browser secure-context features. Mobile carrier CGNAT may prevent direct inbound connections even on domestic internet. Three servers do not guarantee connectivity: use reachable addresses, IPv6 where supported, or an optional independently hosted relay if direct paths fail. A relay is not a data authority. If no path exists, queue locally until a path returns.

## Protocol
Each node has a unique device key and explicitly approved workspace membership. The current PWA generates Ed25519 device keys, keeps private keys non-extractable in IndexedDB and signs outbound requests; peer public keys and bearer tokens are provisioned manually on each node. A formal signed pairing ceremony and durable replay database remain outstanding. Encrypt payloads end-to-end. Discover reachable peers through manually exchanged endpoints or local discovery on the same LAN; discovery alone is not authentication. Maintain links A-B, A-C, B-C where possible. The PWA currently supports one explicitly configured intermediary for the three-device path A→B→C and reverse ACK C→B→A. The relay forwards the signed, end-to-end encrypted wrapper unchanged; it does not decrypt accounting content. The path is limited to one intermediary and requires both network legs. Accepted request nonces are persisted in the node's private replay directory with bounded retention; the rate limiter is still process-local. Store pending envelopes durably; acknowledge only after durable application at the intended recipient. Retry with backoff and deduplicate on receipt. Do not treat relay receipt as recipient acknowledgement.

## Accounting consistency
Replicate immutable events with stable IDs and per-device sequence numbers. Detect gaps and request missing events. Do not silently overwrite conflicting financial records. Validate balanced journal entries and use explicit correction events; define conflict handling before enabling concurrent posting. Revocation and key rotation require explicit policy.

## Acceptance
Test all three pairs, one offline node, relay via the third node, restart and retry, duplicate delivery, conflicting edits, revoked devices, and loss of international connectivity with domestic routes available. Verify actual network reachability on the intended carriers. No guarantee of background delivery when the OS suspends the app.

This document describes the target architecture. The current implementation is a prototype: PWA-mediated one-hop forwarding, HTTPS Node mailboxes, Ed25519 signed enqueue requests and encrypted end-to-end sync are implemented and CI-tested. It is not a production-ready persistent relay or background service.
