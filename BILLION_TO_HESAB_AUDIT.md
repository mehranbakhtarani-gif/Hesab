# Billion → Hesab: Integration Audit (Phase 0)

**Direction:** Billion is the capability source; Hesab is the destination product.  
**Audit date:** 2026-12-17  
**Destination branch:** `integration/billion-capabilities`  
**Protected baseline:** `main` at `2a908210f15863934843d1a0964b040286cbece6`

## 1. Repository baseline

### Hesab (destination)
- Default branch: `main`; baseline commit: `2a908210f15863934843d1a0964b040286cbece6`.
- Repository tree: 43 tracked files.
- Main application: React + TypeScript + Vite 8; React 19; Tailwind CSS 4.
- Existing product areas include overview, ledger/journals, invoices, FIFO inventory, assets/treasury-related workspace, reports, bank reconciliation, audit log, roles, notifications and print workflows.
- Existing accounting domain types and seed/data logic live in `src/types.ts` and `src/data/accountingData.ts`.
- Existing persistence is synchronous JSON serialization to browser localStorage in `src/data/storage.ts`, key `billion_hesab_state_v1`, schema version 1. This is legacy/test data and is explicitly **not required to be preserved** for the new product baseline. The new persistence model may be designed from scratch; no v1 migration is required unless later evidence identifies specific user data that must be retained.
- Existing role model is limited to `accountant | manager | warehouse`; it is UI/domain role metadata, not yet evidence of authenticated multi-user authorization.
- No `README.md` exists on the default branch. The repository currently exposes no GitHub Actions workflow runs.

### Billion (capability source)
- Default branch: `main`; baseline commit: `84e36cb90ae38bf8c2247ec8c3c26e5b13fff7c5`.
- Repository tree: 319 tracked files.
- React 19 + TypeScript + Vite 8, with Dexie, PeerJS and vite-plugin-pwa among its dependencies.
- Relevant modules found include:
  - `src/lib/offlineFirstCore.ts`
  - `src/lib/p2pMeshSync.ts`
  - `src/lib/localBackup.ts`
  - `src/lib/syncConflictResolver.ts`
  - `src/hooks/useLocalFirstMeshSync.ts`
  - `src/hooks/usePWAInstall.ts`
  - Offline, backup, sync, conflict, security and audit UI components.
- The repository contains a substantial automated test suite covering accounting integrity, backup/restore, offline operation, sync conflicts, PWA and security.
- `docs/THREE_DEVICE_RELEASE_READINESS.md` explicitly distinguishes implemented code from physical-device validation. Three-device real-world testing, TURN provisioning, trusted enrollment of all devices, HTTPS certificate setup and a full recovery drill remain outstanding.

## 2. First compatibility findings

1. **Do not copy Billion's application shell or accounting UI into Hesab.** Hesab's current interface and accounting domain remain the product baseline.
2. **Legacy data preservation is not a requirement.** The current `billion_hesab_state_v1` localStorage contents are disposable test data; do not spend implementation effort on a v1 migration. Preserve valuable Hesab code, accounting rules and product identity—not obsolete test records.
3. **Storage is the first architectural dependency.** Design a clean, typed storage/repository boundary for the new product baseline, then implement Dexie/IndexedDB with explicit schema versioning from its first release.
4. **Sync must be domain-aware.** Financial journals, posted invoices and inventory movements must not use blind last-write-wins. Preserve immutable/auditable financial operations and explicit conflict resolution.
5. **Security cannot be transplanted as UI alone.** Authentication, trusted devices, secret handling and authorization need a threat model and backend/service decisions before enabling multi-user or remote sync.
6. **PWA must be configured for Hesab's actual deployment URL.** Billion's current `main` has `base: '/Billion.co/'`; its open PR #4 proposes `/billion-stable-2/`. Neither value should be copied into Hesab without confirming Hesab's own deployment target.
7. **Dependency compatibility looks promising but is not proven.** Both projects use React 19 and Vite 8; Billion's Dexie/PeerJS/PWA packages still need a controlled dependency and build validation in Hesab.

## 3. Capability transfer matrix

| Capability from Billion | Hesab baseline | Decision |
|---|---|---|
| IndexedDB/Dexie local-first persistence | localStorage v1 only | High priority; replace with a clean schema; no legacy migration |
| Offline outbox and retry | Not found in current Hesab tree | High priority after persistence abstraction |
| Encrypted backup, checksum and restore verification | Not found in current Hesab tree | High priority; retain pre-restore safety copy |
| P2P mesh sync, ACK/retry and peer lifecycle | Not found in current Hesab tree | Later phase; requires device identity/security design |
| Conflict resolution and tombstones | Not found in current Hesab tree | Required before enabling multi-device writes |
| PWA install/service worker/cache | No PWA plugin in Hesab package/config | High priority after target hosting path is confirmed |
| Security/RBAC/trusted devices | Three local role labels + audit UI | Extend carefully; distinguish local role UI from real authorization |
| Operational health/audit dashboards | Some audit and bank reconciliation UI already exists | Selectively reuse; avoid duplicate screens |
| Billion accounting UI/domain modules | Hesab already has its own accounting workspaces | Do not transplant wholesale; compare business rules only |

## 4. Risks and open questions for implementation

- Define the new storage schema and its forward migrations from the new initial version; no migration from `billion_hesab_state_v1` is required because current Hesab data is disposable test data.
- Determine whether Hesab remains local-only initially or requires authenticated cloud sync; do not assume Billion's Supabase/Worker infrastructure can be reused without provisioning and secret review.
- Decide the supported deployment target and base path for Hesab before PWA configuration.
- Review all existing Hesab accounting mutations and audit-log writes before introducing an outbox, so every financial mutation is captured exactly once.
- Validate imported Billion modules against Hesab's types and business rules; avoid importing Billion-specific identifiers, branding, storage keys or server assumptions.

## 5. Next implementation sequence

1. Inspect Hesab's accounting types, mutation paths, audit-log behavior and current storage consumers; identify reusable domain logic separately from disposable seed/test data.
2. Define the clean initial persistence schema and typed repository interface; do not implement a v1 localStorage migration.
3. Implement IndexedDB/Dexie persistence and tests using synthetic data, including transaction boundaries and failure recovery.
4. Add durable outbox and idempotency primitives, initially without network transmission.
5. Add encrypted backup/export/import with checksum and restore verification; define recovery behavior for the new schema.
6. Add domain-aware conflict model and tests.
7. Only then design trusted-device enrollment and P2P transport.
8. Add PWA support using Hesab's confirmed hosting path.

## 6. Safety constraints

- This audit is documentation, not a claim that any Billion feature has already been ported.
- Keep `main` unchanged; all integration work stays on `integration/billion-capabilities`.
- Do not treat the current Hesab seed/test records as data that must be migrated. For the new backup/restore feature, require explicit confirmation before replacing an existing backup or current workspace.
- Use synthetic data for tests.
- Do not claim physical-device sync, security certification or production readiness based only on CI.


## 7. Clarification: legacy Hesab data policy

The product owner confirmed that the current Hesab data is not important. This changes the earlier conservative migration assumption: `billion_hesab_state_v1` is not a compatibility target, and a one-time migration is out of scope. The integration must still preserve Hesab's valuable application code, accounting domain behavior, workflows and visual identity. Test and seed records may be discarded or regenerated synthetically. All new persisted data must use the newly defined schema and be covered by tests.
