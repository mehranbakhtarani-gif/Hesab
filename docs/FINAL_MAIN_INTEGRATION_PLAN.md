# Final Main Integration Plan

Baseline: `main` at `93c678721154225652214da82f7c3ea2bd221621`.
Candidate branch: `integration/final-main-merge`, created from that exact main commit.
Source branch: `integration/main-compatible` at `055e8452272b2c889dec0615c5240ddca8e3f748`.
Preview branch: `pwa/preview` at `9e02066b97f0a8fa26727761d60e393d2e377060`.

## Hard constraints
- Do not merge the broad Billion capability PR (#1) into main.
- Do not replace main wholesale with integration/main-compatible.
- Preserve main-only accounting core, IndexedDB vault, LAN mesh relay, and responsive UI work.
- Preserve the integration branch's local-first shared sync, secure device provisioning, FIFO inventory, purchase orders, and purchase-invoice reconciliation.
- Keep Supabase service-role credentials out of the browser bundle.
- Keep offline operation independent of Supabase availability.
- Do not claim cross-device sync is accepted until records are exchanged and reconciled on two actual devices.
- Do not change production data or the Billion Supabase project.

## Verified branch divergence
- main vs integration/main-compatible: diverged; integration has 562 commits not in main and main has 3 commits not in integration.
- Main-only commits include LAN mesh relay/accounting core upgrades, mobile responsiveness, and subsequent financial-module enhancements.
- The compared file set contains extensive overlap in App.tsx, storage.ts, types.ts, accountingData tests, enterprise engines, and shared UI. File replacement is unsafe.
- integration/main-compatible vs pwa/preview: diverged; 124 commits ahead, 31 behind, 38 changed files in the comparison. Do not merge wholesale.

## Integration workstreams
1. Establish a main-based candidate branch (done).
2. Port non-conflicting sync and purchasing modules, migrations, tests, and CI support.
3. Reconcile overlapping App, storage, types, and UI code while preserving main's accounting and LAN capabilities.
4. Run typecheck, complete unit suite, production build, and PWA build on the candidate.
5. Deploy only to preview; verify service worker, offline reload, and login screen.
6. Perform actual two-device sync acceptance; then open a focused PR to main.
7. Merge only after all checks pass and review confirms no main-only features were lost.

## Current acceptance gaps
- Actual two-device record exchange and conflict resolution remain unverified.
- Offline reload after first successful install and service-worker control remain unverified in a real browser.
- Domestic/LAN deployment endpoint is not configured.
- Supabase currently has no canonical shared business records, so successful authentication is not evidence of sync.
- Preview still does not contain the latest validated integration changes.

This file is a plan and audit record, not evidence that the above acceptance gates have passed.


## Latest-main integration pass — 2026-12-18

- A clean candidate branch was created from the latest main commit `3d0bc7c22c230fad3f9749fef6dae9d076e26b1b`; the previous draft branch was not rebased or force-pushed.
- The isolated Billion capability modules, local-first database, purchase-order domain modules, and shared API modules were transplanted onto that base while preserving the latest main UI/workspace files.
- Main's newer `subcontractJobs` storage key was retained and added to backup serialization.
- The app now has an offline-first login gate. A valid shared session starts sync only after IndexedDB vault recovery; remote changes are persisted locally before the app reloads to hydrate React state.
- A shared conflict panel is mounted in the app and offers explicit local/remote resolution.
- Three-device acceptance is deferred by request. No claim of multi-device sync acceptance is made.
- Current validation candidate: `572d695d456a94cc2492fe09a38e423beb22a924`. CI must pass TypeScript, all data tests, and production build before this branch is eligible for review or preview publication.
