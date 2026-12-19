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


## Validation and preview results — 2026-12-18

- Shared record allowlist now includes `fifoLayers` and `subcontractJobs`, and the local storage-key map includes both. FIFO cost layers are necessary for consistent inventory costing; subcontract jobs are shared operational records.
- Migration `hesab_shared_fifo_subcontract_records` was applied to the dedicated Hesab Supabase project. Verification confirmed both keys in the table CHECK constraint and in `hesab_apply_record_batch`; the security issue check returned no warning findings.
- Bootstrap no longer bulk-enqueues legacy local-only rows. After bootstrap, first inserts and later edits of canonical shared keys are eligible for the outbox.
- GitHub Pages had a broken root base path and the PWA plugin had been omitted from the latest-main Vite config. The prior PWA configuration was restored with `/Hesab/` as the Pages base, Workbox/service-worker generation, and a deployment guard for the manifest, service worker, and asset prefix.
- Latest integration validation on `b70411de51cb6c7e5394bea32d3075cf2aad8d3f`: TypeScript passed, 91/91 unit tests passed, and production build passed.
- Latest PWA deployment on `pwa/preview` completed successfully. A live browser smoke test verified the login screen, exactly three device choices, offline continuation, dashboard rendering, and navigation to Accounting Documents, with no visible broken assets or runtime errors. No password was entered and no business records were modified.
- Three-device shared-sync acceptance remains deferred as requested; shared cross-device operation is not certified.


## Procurement UI integration

- Purchase Orders Workspace is now mounted in the Inventory tab and connected to persisted purchase-order state, role permissions, audit events, backup restore, and reset behavior.
- Receipt posting returns both the embedded inventory FIFO layers and the central `FifoCostLayer` ledger rows. The App persists purchase order, inventory, FIFO layers, and warehouse movement together through `saveStoredBatch`.
- Supplier invoice composer can select a purchase order with received quantities. Before posting, the App validates supplier identity, billed quantities, and net invoice value against actual FIFO receipt value. A linked receipt is not added to inventory a second time when the supplier invoice posts; the invoice remains the canonical payable/journal document.
- Duplicate order numbers and repeated stock posting are rejected. Persian/Arabic date digits are accepted for purchase-order dates.


## Offline procurement acceptance test — 2026-12-18

- In a separate browser-only offline session, created temporary order `TEST-PO-20261218`, approved it, marked it ordered, and received one of two units at actual cost 650 with reference `TEST-GRN-20261218`.
- Verified order state `دریافت ناقص`, stock value increased by exactly 650 IRR, and the cardex showed the FIFO receipt layer.
- Verified that order approval and receipt alone did not create a supplier payable or journal entry.
- Full Program Reset succeeded in that isolated browser session; the temporary order disappeared and stock value returned to its pre-test amount.
- No password was entered, shared sync was not connected, and no business records were modified in the live shared workspace.


## Offline supplier-invoice acceptance test — 2026-12-18

- In a second isolated offline browser session, created and received a one-unit purchase order at 650 IRR, then created a purchase/import invoice for the same supplier, item, quantity, and net value with the PO selected.
- Invoice `INV-1404-0424` posted successfully and generated one accounting document `DOC-1404-0531`.
- Stock remained at the post-GRN quantity/value after invoice posting; no second FIFO layer or inventory increase was observed.
- Full Program Reset removed the temporary invoice, PO, GRN, journal, and FIFO layer and restored the pre-test stock quantity/value.
- No password was entered and no shared/cloud sync was connected.


## Cash-shift close UI smoke test — 2026-12-18

- The Treasury page shows the `بستن شیفت و گزارش Z صندوق` action for users with voucher-creation permission.
- The modal renders cash denomination counts, loose cash, expected/counted POS totals, variance summary, notes, Print Z, and Confirm/Close controls.
- The modal opened and closed without saving; no journal entry or cash-shift report was created during this UI-only check.


## Fixed-asset depreciation reconciliation — 2026-12-18

- Added a Hesab-native reconciliation engine using the live `FixedAsset` and `JournalEntry` models (Jalali dates, Persian posted status, and `lineItems`).
- Compares active and fully depreciated asset subledger accumulated depreciation against the general-ledger balance in account `20199`; disposed assets are excluded because the disposal workflow clears their accumulated-depreciation balance.
- Reports mismatches, unsupported ledger amounts, and multiple depreciation journals in one Jalali month.
- The monthly depreciation action now refuses a second posted depreciation journal for the same month.
- Unit coverage added for matching balances, duplicate periods, draft exclusion, disposed assets, fully depreciated assets, and disposal-journal exclusion.
- This is a reconciliation control, not a full depreciation-policy engine: useful-life conventions, salvage value, partial-month proration, and disposal gain/loss policy still need accounting review.


## Current candidate integration snapshot — 2026-12-19

- Current candidate: `integration/final-main-merge-v2` at `a67b357c29476f14c75cf447d28a3950749e30bb`.
- Current main: `47128717e87ddff136f72661333750c337c6bca2`.
- Compare: candidate is 310 commits ahead and 6 behind main. Do not interpret this as a safe wholesale merge; inspect the exact six main-side commits and final diff before release.
- Candidate has completed PRs #23/#24 (Jalali aging consistency), #25/#27/#29 (Billion reorder forecast and workspace parity), #26/#28/#30 (capability audit and workflow/acceptance documentation).
- Candidate CI and Chromium Playwright passed on PR #30: runs 50504688395 and 50504688394.
- The deployed-PWA workflow now matches main's Node.js 24 and successful-PWA-preview trigger. The public deployed PWA has a manual 11/11 Playwright acceptance result (run 50500895352); an observed automatic post-deployment run is still pending.
- Main's existing LAN mesh and accounting capabilities remain protected. No app integration has been merged to main; PR #15 remains Draft.
- Do not transplant the candidate into `pwa/preview`: that branch has a highly divergent history. A reviewed selective promotion is required.
- Remaining release gates: LAN/domestic endpoint deployment, explicit three-device acceptance, owner-approved fixed-asset depreciation conventions, and final candidate-to-main diff review.
