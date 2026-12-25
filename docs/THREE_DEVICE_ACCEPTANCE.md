# Three-device acceptance plan

## Registered device identities

The shared workspace currently allows these three device IDs:
- `mehran_mobile`
- `ehsan_mobile`
- `shop_laptop`

Each device must maintain its own independent IndexedDB database and remain fully usable offline. There is no permanent master device.

## Required topology

- Direct P2P: devices establish peer connections and replicate supported business records through durable publication intents, receiver validation, deduplication and persist-before-ACK.
- Supabase: authenticated cloud sync and encrypted cloud backup/restore.
- Local-first: a device can create/read/commit records when both P2P and Supabase are unavailable.
- No LAN relay or self-hosted sync server.

## Automated acceptance

1. Open three isolated browser contexts with distinct device identities.
2. Pair all three device pairs and verify each device sees the other two as peers.
3. Commit a business mutation on device A and verify B and C persist it before ACK.
4. Disconnect C, commit on A, reconnect C, and verify durable outbox replay.
5. Restart B after receiver persistence but before ACK; duplicate delivery must not duplicate the business record.
6. Make concurrent edits to the same record and verify deterministic conflict capture without silent overwrite.
7. Disable Supabase and network access; verify local reads/writes and startup still work.
8. Restore an encrypted cloud backup and verify wrong passphrase/tampered ciphertext leaves existing local data unchanged.

## Physical-device acceptance

- Use two Android devices and the shop laptop/PWA.
- Test mobile carrier, Wi-Fi, network switching, background/foreground, browser restart, app restart and device sleep.
- Verify P2P recovery through real NAT conditions; use TURN only if the product explicitly adopts it as a transport dependency.
- Verify Supabase sync and encrypted backup with authenticated sessions on all three devices.
- Capture run IDs, exact app SHA, device/browser versions, network conditions and logs.

## Current checkpoint — 2026-12-25

The automated test `tests/e2e/p2p-three-device-webrtc.spec.ts` passed on PR #242 head `4bc9130a8c0d5c0f27873f9ac6065f21b80f8f3c`: all three isolated browser contexts formed a full mesh, one durable operation reached both peers, both receivers persisted before ACK, per-peer outboxes drained and no duplicate records were created. The connected Supabase project has two devices with active sessions; the third device currently has no active session. This is browser automation, not physical-device acceptance. Do not mark this phase complete until all three real devices pass the matrix above.
