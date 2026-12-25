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


## Verified implementation update — 2026-12-24

The original gap statement above predates the encrypted cloud-backup implementation and is now stale. The implementation exists; live authenticated acceptance remains open.

### Implemented in the current Integration tree

- `src/data/cloudBackup.ts` provides authenticated `cloud_backup_upload`, `cloud_backup_list`, `cloud_backup_download` and `cloud_backup_delete` requests through the shared Supabase Edge Function.
- Upload accepts the existing client-encrypted `BILLION_HESAB_ENC_V1` AES-GCM/PBKDF2 envelope, calculates SHA-256 and a unique backup ID, validates the returned manifest, then downloads the object again and compares the exact serialized encrypted envelope before reporting success.
- The Edge Function validates the envelope and authenticated device session, stores private encrypted objects, and manages versioned manifests. The migration `20261224121142_hesab_encrypted_cloud_backups.sql` creates the manifest table with RLS enabled and grants access only to `service_role`; it creates/configures the private `hesab-encrypted-backups` bucket when Supabase Storage is available.
- The client-side manifest unit test validates required algorithm, KDF, digest, size, device and timestamp fields.
- The deployed legacy `backup_upload` contract is retained separately; the newer versioned cloud-backup actions do not imply that a real restore has been accepted.

### Still not accepted / evidence missing

1. No authenticated end-to-end upload/list/download/delete round trip has been verified against the connected Supabase project in this checkpoint; no actual backup object and manifest have been confirmed.
2. The current unit test covers manifest shape only. It does not exercise authenticated Edge Function calls, private Storage authorization, interrupted upload cleanup, object/manifest consistency or real digest read-back.
3. Wrong-passphrase rejection, tampered ciphertext rejection and exact restore into the durable local restore journal must be exercised end-to-end, including interruption and restart. Do not equate downloading the encrypted envelope with a successful restore.
4. Verify access boundaries across all enrolled devices and ensure a device cannot delete or enumerate an unrelated workspace's restore points.
5. Keep local read/write/startup independent of Supabase outage and invalid/missing session throughout all cloud-backup flows.

**Status:** implementation present; production acceptance incomplete. Do not report cloud backup/restore as complete until a real authenticated round trip and restore are demonstrated without altering existing local data on failure.

## Live project checkpoint — 2026-12-25

- Supabase Edge Function `hesab-shared-api` is deployed at version 12.
- The `hesab-encrypted-backups` Storage bucket is private.
- Direct table reads for `anon` and `authenticated` are denied; `service_role` retains the required access.
- The live manifest table currently contains zero accepted backup restore points. No authenticated upload/list/download/read-back/restore round-trip has been completed against the connected project.
- Do not use a manifest unit test, private-bucket configuration or successful shared-sync RPC as evidence that encrypted cloud backup/restore is accepted.
- The next gate requires an authenticated device session and a real encrypted envelope; credentials or session tokens must not be copied into source control or chat.
