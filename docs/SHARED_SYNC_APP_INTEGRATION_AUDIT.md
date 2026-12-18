# Shared Sync App Integration Audit

Date: 2026-12-18
Branch: integration/final-main-merge
Audited base: 151d2ac2a19663108a748a9df82384ea82de0f52

## Current verified wiring

- App.tsx does not import or render LoginScreen.
- App.tsx does not call runSharedSyncCycle or resolveSharedSyncConflict.
- Startup currently calls recoverMissingKeysFromIndexedDb, then sets idbReady.
- persistDomainKey writes through saveStored and also calls the legacy mirrorToIndexedDb.
- saveStored now writes canonical shared records to the local-first IndexedDB/outbox when the serialized localStorage value changes.
- The Sync engine performs initial snapshot reconciliation, then incremental pull and pending push. It preserves differing local/remote values as explicit conflicts.
- Remote record application updates IndexedDB and localStorage. It does not update React state already loaded by App.tsx.

## Integration hazards to resolve before enabling Sync

1. React state hydration: after a remote apply, the in-memory React state can remain stale. The application needs a typed hydration/apply layer for every shared key, or a controlled reload strategy that cannot lose pending edits.
2. First-render persistence: App.tsx persistence effects run after idbReady. Missing localStorage keys can be initialized from demo/default state; because saveStored now has outbox side effects, these defaults may be queued as local business data. Initial defaults must not be mistaken for user-created records.
3. Startup ordering: legacy IndexedDB Vault recovery, localStorage-to-shared-IndexedDB migration, login/offline continuation, and remote snapshot reconciliation need an explicit order. Sync must not start before local recovery completes.
4. Dual IndexedDB paths: the legacy Vault mirror and the shared-sync record/outbox database serve different purposes. Keep both; define which one is authoritative for recovery and ensure writes cannot race or overwrite one another.
5. Session/device identity: online login should establish the shared session and selected device. Offline continuation should remain local-only and must not imply a server-authenticated session.
6. Conflict UX: open conflicts need a visible count/list and explicit local-vs-remote resolution. A failed or offline cycle must leave pending changes intact.
7. Shared-key coverage: the storage allowlist includes canonical accounting records and settings. Device credentials, theme, local role/session preferences, offline UI queue, and local snapshots must remain local unless deliberately specified otherwise.

## Required implementation sequence

1. Add a dedicated startup state machine: recovering_local -> login_required -> local_ready or shared_ready.
2. Complete legacy Vault recovery before any state persistence effect can enqueue records.
3. Add an explicit persistence mode so initial/default hydration does not create outbox changes. Only user-originated mutations should enqueue.
4. Add typed shared-record hydration for all shared keys; remote apply must update the visible React state without echoing the same remote value back into the outbox.
5. Render the existing three-device LoginScreen. Offline continuation opens only the local copy. Online login runs snapshot reconciliation before declaring shared mode ready.
6. Start one serialized sync cycle after online login, then on reconnect and a conservative interval. Keep the existing LAN Mesh controls independent.
7. Surface sync status, pending count, and conflicts. Never label the workspace synchronized until the cycle succeeds.
8. Add tests for first-use defaults, existing local data, remote-only records, equal records, divergent records, tombstones, reconnect, concurrent local edit during push, and offline failure.

## Acceptance criteria

- Existing local data survives startup and login without silent replacement.
- First-use demo/default values are not uploaded as real business records.
- A remote update becomes visible in the UI and is not re-enqueued as a local edit.
- A local edit remains available offline and is pushed only after authenticated online sync.
- A divergent edit creates a conflict and neither side is silently discarded.
- A successful two-device test proves the same record version and value on both devices.
- The original main branch and current PWA preview remain unchanged until explicit approval.

## Current conclusion

The storage and Sync modules exist, but the application-level integration is not complete. Do not enable automatic Sync or publish this candidate as a working shared workspace until the hazards and acceptance criteria above are addressed.