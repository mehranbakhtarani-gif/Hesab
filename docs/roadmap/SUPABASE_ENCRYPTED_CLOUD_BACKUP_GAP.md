# Supabase encrypted cloud backup and restore gap

Baseline: `fe7345ff47107fc0240d3855ea188851b780d9bf`.

## Verified current behavior

- The shared Supabase Edge Function exposes the authenticated shared-workspace API (setup/login/logout/snapshot/pull/apply) and the client maintains a durable local sync outbox.
- The app can export a complete JSON backup and a passphrase-encrypted JSON envelope. Encryption is performed client-side through the existing backup crypto helpers.
- Backup export includes bank reconciliation sessions and audit events. Local snapshots and selected workspace-folder backups are also supported.
- The current export path downloads a file to the user; no verified Supabase Storage upload, remote backup catalog, manifest read-back verification or cloud restore flow was found in the inspected implementation.
- Shared-record replication is not a backup archive: it does not provide immutable historical backup versions or restore-point management.

## Required design constraints

1. Encrypt the complete backup client-side before upload. The server and Storage bucket must never receive the passphrase or plaintext payload.
2. Use authenticated device sessions and server-side authorization; never expose service-role credentials to the browser.
3. Use private Storage objects with per-workspace/device scoped paths and strict policies. No public bucket.
4. Upload to a temporary object, verify size and cryptographic digest, then publish an immutable manifest/restore point. A partial upload must not appear as a valid backup.
5. Manifest records schema version, ciphertext algorithm/version, nonce/salt/KDF parameters, digest, byte size, created timestamp, device ID and object key; it must not contain secrets.
6. Support listing, retention policy, download, local decryption, integrity verification and explicit restore confirmation.
7. Restore must reuse the existing durable backup-restore journal and single local IndexedDB commit boundary; cloud availability must never be required for local writes or startup.
8. A failed download, wrong passphrase, corrupt ciphertext, digest mismatch or interrupted restore must leave current local data unchanged.
9. Keep manual encrypted JSON export/import as an independent fallback.

## Acceptance tests

- Upload encrypted backup and verify the exact ciphertext digest/size after read-back.
- Storage object is inaccessible without a valid authenticated session.
- Wrong passphrase and tampered ciphertext are rejected before restore.
- Interrupted upload leaves no published manifest.
- Interrupted restore replays safely or leaves the pre-restore state intact.
- List and restore a historical point-in-time backup.
- Three-device permissions prevent one device from listing/deleting another workspace's unrelated objects.
- Local accounting read/write/startup works with Supabase unavailable.

Do not mark cloud backup complete based on shared snapshot/pull/apply or local encrypted download alone.
