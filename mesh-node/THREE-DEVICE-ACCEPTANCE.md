# Three-device physical acceptance runbook

This runbook is for the first real-device test of the Hesab mesh integration. It does not mark physical acceptance complete. Use disposable test data only; do not use production financial records or production credentials.

## Test topology

| Role | Device ID | Required links |
|---|---|---|
| A | `device-A` | A→B and A→C (direct, if available) |
| B | `device-B` | A→B and B→C; acts as the single intermediary |
| C | `device-C` | B→C and ACK return C→B→A |

Use three distinct physical devices or hosts. Record OS version, Hesab build/commit, Node version, carrier/Wi-Fi, public hostname, TLS issuer and test timestamp for each node. Never record bearer tokens, private keys, invitation secrets or full encrypted payloads in the test report.

## Preconditions

- Install the same tested Hesab integration build on A, B and C.
- Run one Node mesh service per node on a persistent host with Node.js 20+.
- Give every node a unique `MESH_DEVICE_ID`, local `MESH_TOKEN` (32+ random characters), TLS key/certificate, HTTPS hostname and persistent `MESH_DIR`.
- Configure a durable `MESH_PEER_REGISTRY_FILE` on each node. Keep registry files, TLS private keys and tokens out of Git and out of screenshots/logs.
- Configure peer public keys and sender tokens in both directions. Pair A↔B, B↔C and A↔C independently; a one-way pairing is not reciprocal.
- For B→C autonomous forwarding, configure the same dedicated B-to-C relay-operator secret in B's `MESH_RELAY_FORWARD_TARGETS` entry for C and C's `MESH_RELAY_OPERATOR_TOKENS` entry for B. It must be unique and distinct from every node, peer and admin token.
- For the return route, configure the corresponding C-to-B relay operator and B-to-A target if the chosen topology uses the relay for ACKs.
- Ensure all HTTPS certificates validate on the actual mobile devices. Do not disable certificate validation to make a test pass.

## Test sequence

1. **Baseline and identity:** On each node, call authenticated `GET /health`. Confirm the reported device identity matches its configured ID. Confirm each device displays the expected public-key fingerprint. Verify A, B and C are distinct.
2. **Reciprocal pairing:** Complete the signed challenge/accept workflow A→B, B→A, B→C, C→B, A→C and C→A. Query authenticated `GET /pairing/status` on every node. Each node must list the other two IDs. Query `GET /pairing/reciprocal-status`; require a complete result for every configured peer. If a pairing response is lost, test the documented 24-hour recovery flow using the same invitation ID, device ID and fingerprint.
3. **Direct encrypted sync:** Send a disposable encrypted test operation A→C directly. Confirm it appears once in C's inbox, is applied once, and its encrypted ACK reaches A. Repeat C→A.
4. **Intermediary path:** Temporarily make the direct A↔C path unavailable without disabling A↔B or B↔C. Send A→C through B. Confirm B durably queues and forwards the opaque envelope, C receives/applies it once, and the ACK returns C→B→A. Restore the direct path after the test.
5. **Restart durability:** Stop B after it has durably accepted a relay item but before forwarding. Restart B. Confirm the item is retried and delivered once. Repeat with B stopped after forwarding but before recording target confirmation; duplicate delivery must remain idempotent.
6. **Offline/retry behavior:** Make C unavailable, enqueue one disposable operation through B, and confirm the queue remains durable with a future retry time. Restore C and confirm eventual delivery and ACK. No item may be silently dropped.
7. **Replay and authorization negatives:** Replay a previously accepted signed request/nonce; it must be rejected. Try an unknown peer token, wrong device ID, altered body/signature, wrong relay operator, wrong target and expired/consumed invitation; each must fail closed. Do not include credential values in evidence.
8. **Revocation:** Revoke a disposable test peer from the coordinator. Verify the peer is removed locally and from every configured remote registry. If any remote result is pending or unavailable, record revocation as incomplete and verify/retry manually on that node.
9. **Network matrix:** Repeat the essential health, direct sync, intermediary sync and ACK tests on each intended Iranian carrier/SIM and on Wi-Fi. Record DNS, TLS, inbound reachability, CGNAT/firewall behavior, latency and outage recovery. A successful Wi-Fi run does not pass carrier acceptance.
10. **Recovery and accounting invariants:** Restart each node, close/reopen each PWA, and verify pending operations, ACK state, replay protection and spool contents remain consistent. Confirm no duplicate posting, missing operation, broken causal sequence or unbalanced test transaction.

## Pass criteria

Physical acceptance passes only when all three devices complete the reciprocal registry checks; direct and intermediary paths work in both directions; restart, retry and duplicate tests pass; replay/authorization negatives fail closed; revocation is confirmed on every node; and the required carrier matrix passes. Attach redacted logs, timestamps and per-step PASS/FAIL results. Any skipped carrier, unavailable endpoint, pending revocation or manual data repair is a failure or an explicitly documented limitation, not a pass.

## Evidence template

| Check | A | B | C | Evidence / notes |
|---|---|---|---|---|
| Identity and TLS | | | | |
| Reciprocal peers | | | | |
| Direct encrypted sync | | | | |
| Relay and return ACK | | | | |
| Restart and retry | | | | |
| Replay rejection | | | | |
| Revocation | | | | |
| Carrier matrix | | | | |
| Recovery/accounting invariants | | | | |

Do not publish this report with secrets, personal data or real accounting payloads.
