# Hesab branch consolidation plan

Updated: 2026-12-18

## Target branch model

- `main`: protected release baseline. Do not write integration work directly here.
- `integration/main-compatible`: canonical integration and release-candidate branch.
- `pwa/preview`: deployable preview branch for browser/PWA acceptance.
- `integration/billion-capabilities`: capability source branch; do not merge wholesale.
- `integration/preview-candidate`: temporary promotion branch; retire after confirming the preview promotion.

## Verified repository state

- `main` currently points to `a5a889c422ddfad230e21a9cd232f5ecfffa9c9e`.
- `integration/main-compatible` currently points to `dfeef0b4e9638ea918f39f40fcf269a4cc166bde`.
- `integration/billion-capabilities` currently points to `f31007f2ded5f3596dcb23cb65b4dbfb9299e62a`.
- `pwa/preview` currently points to `9e02066b97f0a8fa26727761d60e393d2e377060`.
- PR #12 was merged into `pwa/preview` with merge commit `9e02066b97f0a8fa26727761d60e393d2e377060`.
- The PWA Preview workflow run `50334946450` for that commit completed successfully.
- The merged PR does not merge `integration/main-compatible` history into `pwa/preview`; it promotes a selective 15-file tree transplant plus workflow trigger.
- The three active working branches have divergent histories. Compare results:
  - `pwa/preview` vs `integration/main-compatible`: 28 commits ahead and 31 behind from their merge base; 15 changed files in the compare result.
  - `integration/main-compatible` vs `integration/billion-capabilities`: 904 commits ahead and 470 behind from their merge base; 126 changed files in the compare result.
  - `main` vs `pwa/preview`: preview is 469 commits ahead and 1 behind; this is not a safe direct merge signal.

## Consolidation policy

1. Keep `main` unchanged until release acceptance is complete.
2. Keep `integration/main-compatible` as the sole canonical integration branch.
3. Do not merge `integration/billion-capabilities` wholesale. Its compare diff includes 52 data/logic files, 37 mesh-node files, 14 UI components, PWA assets, CI and documentation. Review capability groups and dependencies individually.
4. For each capability group, record: source files, target files, dependency changes, product/domain compatibility, automated tests, manual acceptance requirements, and decision (port, adapt, defer, reject).
5. Prefer small topic branches created from the current `integration/main-compatible`; merge each reviewed topic branch back into that canonical branch through PR and green CI.
6. Promote a tested canonical integration snapshot to `pwa/preview` through a selective promotion PR. Do not merge divergent histories blindly.
7. Only after the release acceptance checklist is complete, create a final PR from `integration/main-compatible` to `main`. Require green CI, review of the complete diff, and explicit release approval.
8. Delete temporary branches only after their contents are verified in their destination and no open PR or needed recovery reference depends on them.

## Workstreams to inventory from Billion

- Local-first persistence, IndexedDB repository and durability.
- Encrypted backup, restore and recovery.
- Domain-aware sync, conflict handling and audit/outbox.
- Three-device peer mesh, pairing, relay, retry and revocation.
- Operational dashboards and report parity.
- PWA installation, service worker, offline behavior and hosting path.
- Security boundaries and server-enforced authorization.

## Explicit non-completion gates

Green CI or a successful Pages deployment does not prove:
- offline reload on a physical device;
- actual two-/three-device synchronization;
- peer reachability on target networks;
- encrypted recovery drill on a disposable workspace;
- server-enforced user/device authorization.

Those require separate acceptance evidence before the final `main` release.
